import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { isTransientDbError, withDbRetry } from '../src/db/index';

describe('Ketahanan Koneksi Cloud SQL (Retry & Deteksi Error Transien)', () => {
  it('mendeteksi DrizzleQueryError dengan cause "Connection terminated unexpectedly" sebagai error transien', () => {
    const pgErr = new Error('Connection terminated unexpectedly');
    const drizzleWrapped = new Error('Failed query: select "key", "value" from "pengaturan_app" where "pengaturan_app"."key" = $1', {
      cause: pgErr,
    });

    assert.equal(isTransientDbError(pgErr), true);
    assert.equal(isTransientDbError(drizzleWrapped), true);
    assert.equal(isTransientDbError({ code: '57P03', message: 'cannot_connect_now' }), true);
    assert.equal(isTransientDbError({ code: 'ECONNRESET', message: 'read ECONNRESET' }), true);

    const constraintErr = Object.assign(new Error('duplicate key value violates unique constraint'), {
      code: '23505',
    });
    assert.equal(isTransientDbError(constraintErr), false);
    assert.equal(isTransientDbError(new Error('syntax error at or near "FROM"')), false);
  });

  it('mengulang query yang terputus secara sementara hingga berhasil tanpa gagal', async () => {
    let attempts = 0;
    const result = await withDbRetry(
      async () => {
        attempts += 1;
        if (attempts < 3) {
          throw new Error('Failed query: select "key", "value" from "pengaturan_app"', {
            cause: new Error('Connection terminated unexpectedly'),
          });
        }
        return { key: 'app_settings', ok: true };
      },
      { maxAttempts: 3, baseDelayMs: 20 }
    );

    assert.equal(attempts, 3);
    assert.deepEqual(result, { key: 'app_settings', ok: true });
  });

  it('tidak mengulang error SQL non-transien dan melempar error segera', async () => {
    let attempts = 0;
    await assert.rejects(
      () =>
        withDbRetry(
          async () => {
            attempts += 1;
            const err = Object.assign(new Error('violates foreign key constraint'), { code: '23503' });
            throw err;
          },
          { maxAttempts: 3, baseDelayMs: 20 }
        ),
      /foreign key constraint/
    );
    assert.equal(attempts, 1);
  });

  it('mendeteksi dan mengulang error ENOENT Unix socket Cloud SQL maupun AggregateError saat cold start', async () => {
    const enoentErr = Object.assign(
      new Error('connect ENOENT /app/cloudsql/jumping-being-8lczw:asia-southeast1:ai-studio-a92bc805/.s.PGSQL.5432'),
      { code: 'ENOENT' }
    );
    const aggErr = new AggregateError([enoentErr], 'All connection attempts failed');
    const drizzleWrapped = new Error('Failed query: select "resep_obat"."id" from "resep_obat"', {
      cause: enoentErr,
    });
    const drizzleAggWrapped = new Error('Failed query: select "resep_obat"."id" from "resep_obat"', {
      cause: aggErr,
    });

    assert.equal(isTransientDbError(enoentErr), true);
    assert.equal(isTransientDbError(drizzleWrapped), true);
    assert.equal(isTransientDbError(drizzleAggWrapped), true);

    let attempts = 0;
    const rows = await withDbRetry(
      async () => {
        attempts += 1;
        if (attempts < 4) {
          throw drizzleWrapped;
        }
        return ['ok'];
      },
      { maxAttempts: 5, baseDelayMs: 20 }
    );
    assert.equal(attempts, 4);
    assert.deepEqual(rows, ['ok']);
  });
});
