import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { IsEmail, IsInt, IsString, Min } from 'class-validator';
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

  @Get('limited')
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  limited() {
    return { ok: true };
  }
}
