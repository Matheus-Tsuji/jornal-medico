// Turso: reutilizar dentro da transação um comando preparado antes do BEGIN encerra a transação no servidor.
import { describe, expect, it, vi } from 'vitest';
import { Db } from '../src/db/index.ts';

describe('comandos preparados com banco remoto', () => {
  it('reaproveita fora da transação e prepara de novo dentro dela', () => {
    const db = new Db(':memory:');
    db.raw.exec('CREATE TABLE t (v TEXT)');
    Object.assign(db, { remote: true });
    const prepare = vi.spyOn(db.raw, 'prepare');
    const insert = () => db.run('INSERT INTO t (v) VALUES (?)', 'x');
    insert();
    insert();
    expect(prepare).toHaveBeenCalledTimes(1);
    db.tx(() => { insert(); insert(); });
    expect(prepare).toHaveBeenCalledTimes(3);
    insert();
    expect(prepare).toHaveBeenCalledTimes(3);
  });

  it('erro original não é escondido por um ROLLBACK que também falha', () => {
    const db = new Db(':memory:');
    expect(() => db.tx(() => { db.raw.exec('COMMIT'); throw new Error('erro original'); })).toThrow('erro original');
  });
});
