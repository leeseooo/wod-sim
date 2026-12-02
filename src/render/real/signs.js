// 간판 아틀라스 칸 예산. 칸이 모자라면 같은 종류의 이미 그린 칸을 다시 쓴다(덮어쓰지 않는다).
import { hashStr } from './rng.js';

export const SIGN_BUDGET = { shop: 38, plate: 12, banner: 8, bus: 6 };

export class SignBudget {
  constructor(atlas, budget = SIGN_BUDGET) {
    this.atlas = atlas;
    this.budget = budget;
    this.used = new Map(); // kind -> [slot]
    this.byKey = new Map();
  }

  // 글자와 종류로 칸 번호를 받는다
  slot(text, kind = 'shop') {
    const key = kind + '|' + text;
    const hit = this.byKey.get(key);
    if (hit !== undefined) return hit;
    const list = this.used.get(kind) ?? [];
    this.used.set(kind, list);
    let s;
    if (list.length < (this.budget[kind] ?? 8)) {
      s = this.atlas.slot(text, kind);
      list.push(s);
    } else {
      s = list[hashStr(text) % list.length];
    }
    this.byKey.set(key, s);
    return s;
  }

  uv(text, kind = 'shop') {
    return this.atlas.uv(this.slot(text, kind));
  }
}
