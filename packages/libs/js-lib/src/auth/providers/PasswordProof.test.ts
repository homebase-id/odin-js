import { expect, it } from 'vitest';
import { getRandom16ByteArray, uint8ArrayToBase64 } from '../../helpers/DataUtil';
import { createEccPair } from './EccKeyProvider';
import { prepareAuthPassword } from './PasswordProof';

it('proves the password without sending it, and never twice the same', async () => {
  const { publicKey } = await createEccPair();
  const random = () => uint8ArrayToBase64(getRandom16ByteArray());
  const nonce = {
    crc: 7,
    id: 'x',
    nonce64: random(),
    publicJwk: JSON.stringify(await crypto.subtle.exportKey('jwk', publicKey)),
    saltKek64: random(),
    saltPassword64: random(),
  };
  const proofs = await Promise.all([1, 2].map(() => prepareAuthPassword('a password', nonce)));
  for (const proof of proofs) {
    expect(proof).toMatchObject({ nonce64: nonce.nonce64, crc: 7 });
    expect(JSON.stringify(proof)).not.toContain('a password');
  }
  expect(proofs[0].nonceHashedPassword64).toBe(proofs[1].nonceHashedPassword64);
  expect(proofs[0].gcmEncrypted64).not.toBe(proofs[1].gcmEncrypted64);
});
