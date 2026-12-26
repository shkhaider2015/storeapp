import { ConfigModule as NestConfigModule, ConfigService } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { AppConfig } from './app-config.service';
import { CONFIG_OPTIONS, withBlanksUnset } from './config-options';

describe('configuration', () => {
  const saved = { ...process.env };
  afterEach(() => {
    process.env = { ...saved };
  });

  it('serves an empty line of an env file as unset, not as an empty string', async () => {
    process.env = {
      ...saved,
      DB_HOST: 'localhost',
      DB_NAME: 'storeapp',
      DB_USER: 'app_rw',
      DB_PASSWORD: 'secret-value',
      REDIS_URL: 'redis://localhost:6379',
      JWT_ACCESS_SECRET: 'a-test-secret-that-is-at-least-32-chars',
      // As `TWILIO_STATUS_CALLBACK_URL=` in .env.example: Node sets it to ''.
      TWILIO_STATUS_CALLBACK_URL: '',
      S3_ENDPOINT: '',
    };
    const moduleRef = await Test.createTestingModule({
      imports: [NestConfigModule.forRoot({ ...CONFIG_OPTIONS, cache: false })],
    }).compile();
    const config = new AppConfig(moduleRef.get(ConfigService));
    expect(config.get('TWILIO_STATUS_CALLBACK_URL')).toBeUndefined();
    expect(config.get('S3_ENDPOINT')).toBeUndefined();
    expect(config.get('DB_HOST')).toBe('localhost');
    await moduleRef.close();
  });

  it('keeps what validation produced', () => {
    expect(withBlanksUnset({ A: '', B: 'x', C: '' }, { B: 'x', C: 3 })).toEqual({
      A: undefined,
      B: 'x',
      C: 3,
    });
  });
});
