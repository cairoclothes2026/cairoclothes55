import test from 'node:test';
import assert from 'node:assert/strict';
import { editBudget, normalize, parseReturnState, toggleId, comparisonIds } from '../lib/discovery-state.ts';
import { formatNumber, salePrice } from '../lib/number-format.ts';

test('group budget digits without leaking separators to state or jumping the caret', () => {
  assert.deepEqual(editBudget('1000', 4, 'insertText'), { raw: '1000', display: '1,000', caret: 5 });
  assert.deepEqual(editBudget('١٠٬٠٠٠', null, 'insertFromPaste'), { raw: '10000', display: '10,000', caret: 6 });
  assert.deepEqual(editBudget('1,2۳0', 4, 'insertText'), { raw: '1230', display: '1,230', caret: 4 });
  assert.equal(editBudget('1234', 1, 'deleteContentBackward').caret, 1);
  assert.equal(editBudget('1234', 1, 'deleteContentForward').caret, 2);
  assert.equal(editBudget('', 0, 'deleteContentBackward').raw, '');
  assert.equal(editBudget('0', 1, 'insertText').raw, '0');
  assert.equal(editBudget('10001', 5, 'insertText').raw, '10000');
  assert.equal(editBudget('1,2', null, 'insertFromPaste'), null);
  assert.equal(editBudget('12abc', null, 'insertFromPaste'), null);
  for (const locale of ['ar', 'en']) {
    assert.equal(formatNumber(1500, locale), '1,500');
    assert.equal(formatNumber(salePrice(2501, 50), locale), '1,250.5');
  }
});

test('Arabic spelling and digits are searchable without disturbing sizes', () => {
  assert.equal(normalize('  أَزْرَق ٤٢ XL '), 'ازرق 42 xl');
  assert.equal(normalize('عبايـة'), normalize('عبايه'));
  assert.equal(salePrice(199, 35), 129.35);
});
test('no silent replacement at three, removal makes room', () => {
  const ids = comparisonIds(['p1', null, 'p1', 'invalid', 'p2','p3','p4']);
  assert.deepEqual(ids, ['p1','p2','p3']);
  assert.equal(toggleId(ids,'p4'),ids);
  assert.deepEqual(toggleId(toggleId(ids,'p2'),'p4'), ['p1','p3','p4']);
});
test('return state is scoped to the same account and never accepts an unbounded page', () => {
  const state = {account:'shopper',category:'men',price:'250',size:'XL',term:'shirt',available:true,
    attributes:{color:'',fabric:'',pattern:'',piece_type:''},limit:40,offset:190};
  assert.deepEqual(parseReturnState(state,'shopper'),state);
  for(const value of [null,{}, {...state,limit:1e9}, {...state,price:'x'}, {...state,attributes:null}]) {
    assert.equal(parseReturnState(value,'shopper'),null);
  }
  assert.equal(parseReturnState(state,'different'),null);
  assert.equal(parseReturnState(state,null),null);
});

test('sizes from later pages can be requested on desktop and mobile before a size is selected', async () => {
  const { readFile } = await import('node:fs/promises');
  const source = await readFile(new URL('../components/Discovery.tsx', import.meta.url), 'utf8');
  const styles = await readFile(new URL('../components/home/discovery-tools.css', import.meta.url), 'utf8');
  assert.match(source, /hasMore \|\| sizes\.length > 0/);
  assert.match(source, /className="cc-load-sizes"[^>]*onClick=\{\(\) => setAllSizesRequested\(true\)/);
  assert.match(styles.split('@media')[0], /\.cc-home \.cc-size-row \.cc-load-sizes\s*\{[^}]*display:\s*inline-block/);
});
