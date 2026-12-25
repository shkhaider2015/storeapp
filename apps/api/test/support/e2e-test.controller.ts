import { Body, Controller, Get, HttpCode, Param, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsInt, IsString, Min } from 'class-validator';
import { Audit } from '../../src/core/audit/audit.decorator';
import { Idempotent } from '../../src/core/idempotency/idempotent.decorator';

export class EchoDto {
  @IsEmail()
  email!: string;

  @IsInt()
  @Min(1)
  quantity!: number;
}

export class OrderDto {
  @IsString()
  item!: string;
}

let ordersCreated = 0;
export const orderCount = () => ordersCreated;

/** Routes that exist only in e2e tests, to exercise the global HTTP behaviour. */
@Controller('e2e')
export class E2eTestController {
  @Post('echo')
  @HttpCode(200)
  echo(@Body() body: EchoDto) {
    return body;
  }

  @Get('boom')
  boom(): never {
    throw new Error('Payment for ali@example.pk failed, phone +923001234567');
  }

  @Post('orders')
  @Idempotent()
  createOrder(@Body() body: OrderDto) {
    ordersCreated += 1;
    return { id: `order-${ordersCreated}`, item: body.item };
  }

  @Post('exports/:id')
  @HttpCode(200)
  @Audit('e2e.export', { entityType: 'e2e_report', entityIdParam: 'id' })
  exportReport(@Param('id') id: string) {
    return { id };
  }

  @Post('exports-fail/:id')
  @Audit('e2e.export_failed', { entityType: 'e2e_report', entityIdParam: 'id' })
  exportFails(): never {
    throw new Error('export failed');
  }

  @Get('limited')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  limited() {
    return { ok: true };
  }
}

/** An /admin route that forgot its permission decorator: the guard must refuse it. */
@Controller('admin/e2e-unguarded')
export class E2eAdminUnguardedController {
  @Get()
  open() {
    return { leaked: true };
  }
}
