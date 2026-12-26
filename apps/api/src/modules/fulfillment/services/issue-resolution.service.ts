import { HttpStatus, Injectable } from '@nestjs/common';
import {
  type AdminIssueResolution,
  AdminCancelReason,
  type BalanceChoice,
  type CouponDecision,
  ErrorCode,
  ISSUE_RESOLUTION_PERMISSION,
  IssueResolution,
} from '@storeapp/shared';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import { DomainError } from '../../../core/http/domain-error';
import { versionConflict } from '../../../core/http/edit-rules';
import { TransactionService, type Tx } from '../../../core/state-machine/transaction.service';
import { OrderItem } from '../../orders/entities/order-item.entity';
import { staffActor } from '../../orders/services/admin-order-actions.service';
import { OrderCancellationService } from '../../orders/services/order-cancellation.service';
import { type OrderEditRequest, OrderEditService } from '../../orders/services/order-edit.service';
import { OrderStatusService } from '../../orders/services/order-status.service';
import { type FulfillmentIssue } from '../entities/fulfillment-issue.entity';
import { FulfillmentTaskItem } from '../entities/fulfillment-task-item.entity';
import { FulfillmentFlowService } from './fulfillment-flow.service';
import { FulfillmentIssuesService } from './fulfillment-issues.service';

export interface ResolveIssueInput {
  resolution: AdminIssueResolution;
  note: string | null;
  version: number;
  /** SUBSTITUTED: sold instead. */
  variantId?: string;
  couponDecision?: CouponDecision;
  balanceChoice?: BalanceChoice;
}

/** ADMIN's decision about a line that could not be picked (docs/11-workflows.md §5). */
@Injectable()
export class IssueResolutionService {
  constructor(
    private readonly tx: TransactionService,
    private readonly status: OrderStatusService,
    private readonly issues: FulfillmentIssuesService,
    private readonly flow: FulfillmentFlowService,
    private readonly edits: OrderEditService,
    private readonly cancellation: OrderCancellationService,
  ) {}

  async resolve(
    orderId: string,
    issueId: string,
    input: ResolveIssueInput,
    staff: AuthenticatedStaff,
  ): Promise<void> {
    const needed = ISSUE_RESOLUTION_PERMISSION[input.resolution];
    if (needed && !staff.permissions.includes(needed)) {
      throw new DomainError(
        ErrorCode.FORBIDDEN,
        'This decision takes another permission',
        HttpStatus.FORBIDDEN,
      );
    }
    await this.tx.run(async (tx) => {
      const { manager } = tx;
      const order = await this.status.lock(manager, orderId);
      const issue = await this.issues.open(manager, orderId);
      if (issue?.id !== issueId) throw DomainError.notFound('No such open issue');
      if (order.version !== input.version) throw versionConflict();
      const actor = staffActor(staff);
      const by = { staffId: staff.id, note: input.note };
      const why = { reasonCode: input.resolution, ...(input.note && { note: input.note }) };

      switch (input.resolution) {
        case IssueResolution.WAIT_FOR_RESTOCK:
          if (!input.note) {
            throw DomainError.invalidField('note', 'isNotEmpty', 'Say when it is expected');
          }
          await manager.save(
            Object.assign(issue, {
              resolution: input.resolution,
              resolutionNote: input.note,
            }),
          );
          return;

        case IssueResolution.FOUND:
          await this.clearFlag(tx, issue);
          await this.issues.close(manager, issue, input.resolution, by);
          await this.flow.resume(tx, order, actor, 'RESOLVE_ISSUE', why);
          return;

        case IssueResolution.ORDER_CANCELLED:
          await this.cancellation.cancel(tx, order, {
            event: 'CANCEL',
            actor,
            reasonCode: AdminCancelReason.OUT_OF_STOCK,
            note: input.note,
          });
          return;

        case IssueResolution.SUBSTITUTED:
        case IssueResolution.LINE_CANCELLED: {
          const lines = await this.newLines(tx, issue, input);
          await this.edits.applyForIssue(
            tx,
            orderId,
            {
              lines,
              reason: input.note ?? 'Not available at picking',
              couponDecision: input.couponDecision,
              balanceChoice: input.balanceChoice,
            },
            staff,
          );
          await this.issues.takeOff(tx, issue, actor);
          await this.issues.close(manager, issue, input.resolution, by);
          // The edit loaded and changed the order itself.
          await this.flow.repick(tx, await this.status.lock(manager, orderId), actor, why);
        }
      }
    });
  }

  /** The line without the missing units, and the substitute for them. */
  private async newLines(
    { manager }: Tx,
    issue: FulfillmentIssue,
    { resolution, variantId }: ResolveIssueInput,
  ): Promise<NonNullable<OrderEditRequest['lines']>> {
    const items = await manager.findBy(OrderItem, { orderId: issue.orderId });
    const line = items.find((item) => item.id === issue.orderItemId)!;
    const lines: NonNullable<OrderEditRequest['lines']> = [
      { itemId: line.id, quantity: Math.max(0, line.quantity - issue.quantity) },
    ];
    if (resolution !== IssueResolution.SUBSTITUTED) return lines;
    if (!variantId || variantId === line.variantId) {
      throw DomainError.invalidField('variantId', 'isValid', 'Choose another variant');
    }
    // On the order already: more of it. Otherwise a new line.
    const other = items.find((item) => item.variantId === variantId && item.quantity > 0);
    lines.push(
      other
        ? { itemId: other.id, quantity: other.quantity + issue.quantity }
        : { variantId, quantity: issue.quantity },
    );
    return lines;
  }

  private async clearFlag({ manager }: Tx, issue: FulfillmentIssue): Promise<void> {
    const item = await manager.findOneBy(FulfillmentTaskItem, {
      taskId: issue.taskId,
      orderItemId: issue.orderItemId,
    });
    if (item) await manager.save(Object.assign(item, { issue: null, issueNote: null }));
  }
}
