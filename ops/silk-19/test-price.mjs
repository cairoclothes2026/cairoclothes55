import assert from 'node:assert/strict';
import {priceProposal} from '../../public/cc-price-19.mjs';

for(const [base,target] of [[412,410],[424.99,420],[425,430],[468,470],[487,490],[739,740],[1275,1280],[25,30],[.01,10],[14.99,10],[5,10]]){
  const p=priceProposal(base);
  assert.equal(p.rounded,target*100);
  assert.equal(p.proposedBase,target*100);
}
for(const [base,discount] of [[0,0],[500,0],[499,100],[10000000,.01]]){
  assert.equal(priceProposal(base,discount).proposedBase,undefined);
}
for(const [base,discount] of [[-1,0],[NaN,0],[10000000.01,10],[123,110],[100,-5],[12.345,0],[20,1.234]]){
  assert.equal(priceProposal(base,discount),null);
}
assert.equal(priceProposal(10000000,.06).proposedBase,undefined);
assert.equal(priceProposal(499,10).proposedBase,50000);
assert.equal(priceProposal(500,15).rounded,43000);
assert.equal(priceProposal(500,15).proposedBase,50588);
assert.equal(priceProposal(10000000,99.99).current,100000);
let checked=0;
for(let bp=0;bp<=10000;bp++){
  for(const cents of [0,1,499,500,42499,42500,123456,999999998,1000000000,(bp*209759)%1000000000]){
    const p=priceProposal(cents/100,bp/100);
    const final=Number((BigInt(cents)*BigInt(10000-bp)+5000n)/10000n);
    const target=cents>0&&bp<10000?Math.max(1000,Math.floor((final+500)/1000)*1000):0;
    assert.equal(p.current,final);
    assert.equal(p.discount,bp);
    if(target===0||target===final){
      assert.equal(p.proposedBase,undefined);
    }else{
      assert.ok(p.proposedBase>0&&p.proposedBase<=1e9);
      assert.equal(p.rounded,target);
      assert.equal(priceProposal(p.proposedBase/100,bp/100).current,target);
    }
    checked++;
  }
}
console.log('Verified '+checked+' price/discount combinations, including every discount to 2 decimals.');
