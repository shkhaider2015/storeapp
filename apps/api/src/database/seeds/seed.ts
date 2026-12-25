import dataSource from '../data-source';
import { runSeeds } from './run-seeds';

/** `pnpm db:seed`: runs the idempotent seeds against DB_NAME as the schema owner. */
async function main(): Promise<void> {
  await dataSource.initialize();
  try {
    const result = await runSeeds(dataSource);
    for (const [name, inserted] of Object.entries(result)) {
      process.stdout.write(`${name}: ${inserted ? 'inserted' : 'already present'}\n`);
    }
  } finally {
    await dataSource.destroy();
  }
}

main().catch((err: unknown) => {
  process.stderr.write(
    `Seeding failed: ${err instanceof Error ? (err.stack ?? err.message) : String(err)}\n`,
  );
  process.exit(1);
});
