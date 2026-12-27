import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {poseAt} from '../../public/cc-scene-15.mjs';

const read = (path) => readFileSync(new URL('../../'+path,import.meta.url),'utf8');
const css = read('public/cc-header-15.css');
assert.match(css,/animation: cc-field-left 8s linear infinite/);
assert.match(css,/translate3d\(calc\(-1 \* var\(--cc-field-period\)\)/);
assert.doesNotMatch(css,/alternate|reverse/);
assert.match(css,/prefers-reduced-motion: no-preference/);
const ui = read('public/cc-interface-15.css');
for (const [key,seconds] of [['sheet',.625],['drop',.4375],['leave',.40625]]) {
  const stops = ui.split('--cc-'+key+'-ease:linear(')[1].split(')')[0].split(',').map(Number);
  assert.equal(stops.length,1+960*seconds);
  assert.equal(stops[0],0);
  assert.equal(stops.at(-1),1);
  assert.ok(stops.every((s,i)=>!i||s>=stops[i-1]));
}
const hero = read('public/cc-hero-15.mjs');
assert.ok(hero.includes('Math.floor(elapsed * 30 / 1000) % 180'));
assert.ok(hero.includes('prefers-reduced-motion'));
assert.deepEqual(poseAt(0),poseAt(180));
const steps=[0,0,0];
let samples=0;
for(let i=0;i<180;i++){
  const poses=poseAt(i), next=poseAt(i+1);
  for (const [index,pose] of poses.entries()) {
    for (const [side,leg] of pose.legs.entries()) {
      const after=next[index].legs[side];
      if (leg.q>after.q) steps[index]++;
      assert.ok(Object.values(leg).every(Number.isFinite));
      if (leg.q>.11 && after.q<.39 && after.q>leg.q) {
        assert.ok(Math.abs(after.ax-leg.ax-2640/180)<1e-8);
        assert.equal(after.ay,leg.ay);
        samples++;
      }
    }
  }
}
assert.deepEqual(steps,[10,12,10]);
assert.ok(samples>220);
console.log('Pass: left-only field, 960 timing samples/s, 180 poses, 10/12/10 steps, '+samples+' planted-foot checks');
