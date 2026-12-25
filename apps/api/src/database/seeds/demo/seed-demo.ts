import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { DemoSeedModule } from './demo-seed.module';
import { seedDemoCatalog } from './seed-demo-catalog';

/**
 * `pnpm db:seed:demo`: adds the clothing and perfume demo catalogs. Separate from
 * `pnpm db:seed`, which every real store runs too. The worker makes the picture sizes.
 */
async function main(): Promise<void> {
  const app = await NestFactory.createApplicationContext(DemoSeedModule, {
    logger: ['error', 'warn'],
  });
  try {
    for (const [name, added] of Object.entries(await seedDemoCatalog(app))) {
      const outcome =
        added === null
          ? 'skipped (file storage is not configured)'
          : added
            ? 'inserted'
            : 'already present';
      process.stdout.write(`${name}: ${outcome}\n`);
    }
  } finally {
    await app.close();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(
    `Seeding failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(1);
});
