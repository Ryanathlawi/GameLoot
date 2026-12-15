// @vitest-environment node
import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing';
import { armRedeemCode, consumeArmedRedeemCode, REDEEM_HANDOFF_TTL_MS } from '@/entrypoints/utils/redeemHandoff.ts';

describe('redeem handoff', () => {
  beforeEach(() => fakeBrowser.reset());

  it('refuses a code the extension never started (a link from outside)', async () => {
    expect(await consumeArmedRedeemCode('ABCD-EFGH')).toBe(false);
  });

  it('accepts a code the extension started, once only', async () => {
    await armRedeemCode('ABCD-EFGH', 1000);
    expect(await consumeArmedRedeemCode('ABCD-EFGH', 2000)).toBe(true);
    expect(await consumeArmedRedeemCode('ABCD-EFGH', 3000)).toBe(false);
  });

  it('refuses a different code', async () => {
    await armRedeemCode('ABCD-EFGH', 1000);
    expect(await consumeArmedRedeemCode('ZZZZ-ZZZZ', 2000)).toBe(false);
  });

  it('refuses a code started too long ago', async () => {
    await armRedeemCode('ABCD-EFGH', 1000);
    expect(await consumeArmedRedeemCode('ABCD-EFGH', 1000 + REDEEM_HANDOFF_TTL_MS)).toBe(false);
  });
});
