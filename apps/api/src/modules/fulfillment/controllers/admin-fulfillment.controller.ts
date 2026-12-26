import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseEnumPipe,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { FulfillmentStage, Permission, ShipmentStatus } from '@storeapp/shared';
import {
  CurrentStaff,
  RequireAnyPermission,
  RequirePermissions,
} from '../../../core/auth/auth.decorators';
import { type AuthenticatedStaff } from '../../../core/auth/authenticated-staff';
import {
  ApiEnvelopeArrayResponse,
  ApiEnvelopeResponse,
  ApiErrorResponses,
} from '../../../core/swagger/api-responses.decorator';
import {
  AssigneeDto,
  AssignTaskDto,
  BookingDto,
  CheckItemDto,
  MismatchDto,
  PackagesDto,
  ReportIssueDto,
  StageQueueDto,
  TaskDto,
  toStageQueueDto,
  toTaskDto,
} from '../dto/fulfillment.dto';
import { FulfillmentQueryService } from '../services/fulfillment-query.service';
import { assertStage, FulfillmentWorkService } from '../services/fulfillment-work.service';

const { FULFILLMENT_PICK, FULFILLMENT_VERIFY, FULFILLMENT_PACK, ORDERS_ASSIGN_TASKS } = Permission;

/** Stages as they are in addresses. */
const StageParam = { pick: 'pick', verify: 'verify', pack: 'pack' } as const;
type StageParam = (typeof StageParam)[keyof typeof StageParam];

/**
 * The warehouse: queues, tasks and packing (docs/05-api.md "Fulfillment"). Any stage's
 * permission opens these routes; the service checks the one of the task's stage.
 */
@ApiTags('admin: fulfillment')
@Controller('admin/fulfillment')
export class AdminFulfillmentController {
  constructor(
    private readonly query: FulfillmentQueryService,
    private readonly work: FulfillmentWorkService,
  ) {}

  @Get('queues/:stage')
  @RequireAnyPermission(FULFILLMENT_PICK, FULFILLMENT_VERIFY, FULFILLMENT_PACK)
  @ApiParam({ name: 'stage', enum: StageParam })
  @ApiOperation({ summary: 'What waits at a stage, what the caller has and what others have' })
  @ApiEnvelopeResponse(StageQueueDto)
  @ApiErrorResponses(400, 401, 403)
  async queue(
    @Param('stage', new ParseEnumPipe(StageParam)) param: StageParam,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<StageQueueDto> {
    const stage = param.toUpperCase() as FulfillmentStage;
    assertStage(staff, stage);
    return toStageQueueDto(await this.query.queue(stage, staff));
  }

  @Get('tasks/:id')
  @RequireAnyPermission(FULFILLMENT_PICK, FULFILLMENT_VERIFY, FULFILLMENT_PACK, ORDERS_ASSIGN_TASKS)
  @ApiOperation({
    summary: 'One task with its checklist',
    description: 'Customer data only on PACK tasks.',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async task(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    return this.detail(id, staff);
  }

  @Post('tasks/:id/claim')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermission(FULFILLMENT_PICK, FULFILLMENT_VERIFY, FULFILLMENT_PACK)
  @ApiOperation({
    summary: 'Take a waiting task',
    description:
      '409 ALREADY_CLAIMED when somebody was faster, SOD_PICKER_CANNOT_VERIFY for who picked ' +
      'the order (and the other way round).',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async claim(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.claim(id, staff);
    return this.detail(id, staff);
  }

  @Post('tasks/:id/release')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermission(FULFILLMENT_PICK, FULFILLMENT_VERIFY, FULFILLMENT_PACK, ORDERS_ASSIGN_TASKS)
  @ApiOperation({
    summary: 'Put a task back in the queue',
    description: "One's own; somebody else's takes orders.assign_tasks. Ticks are forgotten.",
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async release(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.release(id, staff);
    return this.detail(id, staff);
  }

  @Get('tasks/:id/assignees')
  @RequirePermissions(ORDERS_ASSIGN_TASKS)
  @ApiOperation({ summary: 'Who can be given the task' })
  @ApiEnvelopeArrayResponse(AssigneeDto)
  @ApiErrorResponses(400, 401, 403, 404)
  assignees(@Param('id', ParseUUIDPipe) id: string): Promise<AssigneeDto[]> {
    return this.query.assignees(id);
  }

  @Post('tasks/:id/assign')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(ORDERS_ASSIGN_TASKS)
  @ApiOperation({ summary: 'Give the task to somebody, also when another one has it' })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: AssignTaskDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.assign(id, body.staffUserId, staff);
    return this.detail(id, staff);
  }

  @Patch('tasks/:id/items/:itemId')
  @RequireAnyPermission(FULFILLMENT_PICK, FULFILLMENT_VERIFY)
  @ApiOperation({
    summary: 'Tick units of a line',
    description: '400 SCAN_MISMATCH when the scanned code is of another item.',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async check(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: CheckItemDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.check(id, itemId, body, staff);
    return this.detail(id, staff);
  }

  @Post('tasks/:id/items/:itemId/issue')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(FULFILLMENT_PICK)
  @ApiOperation({
    summary: 'Report a line that cannot be picked',
    description:
      'A damaged unit is written off and replaced when there is another one in stock; the ' +
      'task goes on. Otherwise the order is ON_HOLD until ADMIN decides.',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async reportIssue(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: ReportIssueDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.reportIssue(id, itemId, body, staff);
    return this.detail(id, staff);
  }

  @Post('tasks/:id/complete')
  @HttpCode(HttpStatus.OK)
  @RequireAnyPermission(FULFILLMENT_PICK, FULFILLMENT_VERIFY)
  @ApiOperation({
    summary: 'Picked, or verified: every unit is ticked',
    description: '409 TASK_INCOMPLETE otherwise. The next stage gets its task.',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async complete(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.complete(id, [FulfillmentStage.PICK, FulfillmentStage.VERIFY], staff);
    return this.detail(id, staff);
  }

  @Post('tasks/:id/mismatch')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(FULFILLMENT_VERIFY)
  @ApiOperation({
    summary: 'Send the order back to be picked again',
    description: 'To the same picker when they still can; the other lines keep their ticks.',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async mismatch(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: MismatchDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.mismatch(id, body, staff);
    return this.detail(id, staff);
  }

  @Post('tasks/:id/packages')
  @HttpCode(HttpStatus.ACCEPTED)
  @RequirePermissions(FULFILLMENT_PACK)
  @ApiOperation({
    summary: 'The parcels are packed: book them with the courier',
    description: 'Runs in the worker; poll `booking`. Also corrects the parcels of a failed one.',
  })
  @ApiEnvelopeResponse(BookingDto, HttpStatus.ACCEPTED)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async packages(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: PackagesDto,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<BookingDto> {
    await this.work.pack(id, body.packages, staff);
    return this.bookingOf(id, staff);
  }

  @Get('tasks/:id/booking')
  @RequirePermissions(FULFILLMENT_PACK)
  @ApiOperation({ summary: 'How the booking is going' })
  @ApiEnvelopeResponse(BookingDto)
  @ApiErrorResponses(400, 401, 403, 404)
  async booking(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<BookingDto> {
    return this.bookingOf(id, staff);
  }

  @Post('tasks/:id/ready')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(FULFILLMENT_PACK)
  @ApiOperation({
    summary: 'Labelled and boxed: ready for the rider',
    description: '409 BOOKING_REQUIRED without a booking and its label.',
  })
  @ApiEnvelopeResponse(TaskDto)
  @ApiErrorResponses(400, 401, 403, 404, 409)
  async ready(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentStaff() staff: AuthenticatedStaff,
  ): Promise<TaskDto> {
    await this.work.complete(id, [FulfillmentStage.PACK], staff);
    return this.detail(id, staff);
  }

  private async detail(id: string, staff: AuthenticatedStaff): Promise<TaskDto> {
    return toTaskDto(await this.query.detail(id, staff));
  }

  private async bookingOf(id: string, staff: AuthenticatedStaff): Promise<BookingDto> {
    const shipment = (await this.detail(id, staff)).packing?.shipment ?? null;
    return {
      shipment,
      ready: shipment?.status === ShipmentStatus.BOOKED && shipment.hasLabel,
    };
  }
}
