// Points d'extension (SV.Ext, core.js) : même ordre que les anciennes greffes emboîtées, gardes, résultat, méthodes async
import fs from 'fs';
import vm from 'vm';
import assert from 'assert';
globalThis.window = globalThis;
globalThis.SV = globalThis.SV || {};
vm.runInThisContext(fs.readFileSync('src/core.js', 'utf8'), { filename: 'src/core.js' });
const X = SV.Ext;

// 1. référence : greffes emboîtées à l'ancienne (après, garde, après)
function legacy() {
  const log = [],
    o = {
      mode: '',
      base() {
        log.push('base');
        return 1;
      },
    };
  const b0 = o.base;
  o.base = function () {
    const r = b0.apply(this, arguments);
    log.push('a1');
    return r;
  };
  const b1 = o.base;
  o.base = function () {
    if (this.mode === 'plan') {
      log.push('g');
      return;
    }
    return b1.apply(this, arguments);
  };
  const b2 = o.base;
  o.base = function () {
    const r = b2.apply(this, arguments);
    log.push('a2');
    return r;
  };
  return { o, log };
}
function pointed() {
  const log = [],
    o = {
      mode: '',
      base() {
        log.push('base');
        return 1;
      },
    };
  X.point(o, 'base', 't');
  X.after(
    o,
    'base',
    function () {
      log.push('a1');
    },
    'm1'
  );
  X.guard(
    o,
    'base',
    function () {
      if (this.mode === 'plan') {
        log.push('g');
        return true;
      }
    },
    'm2'
  );
  X.after(
    o,
    'base',
    function () {
      log.push('a2');
    },
    'm3'
  );
  return { o, log };
}
for (const mode of ['', 'plan']) {
  const L = legacy(),
    P = pointed();
  L.o.mode = P.o.mode = mode;
  const rl = L.o.base(),
    rp = P.o.base();
  assert.deepStrictEqual(P.log, L.log, 'ordre identique aux greffes (' + (mode || 'normal') + ')');
  assert.strictEqual(rp, rl, 'même résultat');
}
assert.deepStrictEqual(X.layers('base'), ['t (base)', 'm1', 'm2 (garde)', 'm3']);

// 2. arguments transmis, résultat remplacé seulement par une valeur définie, this conservé
{
  const o = {
    k: 10,
    f(a, b) {
      return a + b;
    },
  };
  X.after(o, 'f', function (r, a, b) {
    assert.strictEqual(this, o);
    assert.deepStrictEqual([a, b], [2, 3]);
  });
  X.after(o, 'f', function (r) {
    return r * this.k;
  });
  assert.strictEqual(o.f(2, 3), 50);
  // un point n'est créé qu'une fois
  const f = o.f;
  X.point(o, 'f');
  assert.strictEqual(o.f, f);
}

// 3. méthode async : chaque couche attend la précédente
{
  const seen = [],
    o = {
      async g() {
        await null;
        seen.push('base');
        return { v: 1 };
      },
    };
  X.after(o, 'g', async function (R) {
    await null;
    seen.push('a1');
    R.inter = true;
  });
  X.after(o, 'g', function (R) {
    seen.push('a2:' + !!R.inter);
  });
  const R = await o.g();
  assert.deepStrictEqual(seen, ['base', 'a1', 'a2:true']);
  assert.deepStrictEqual(R, { v: 1, inter: true });
}

// 4. une couche qui échoue remonte l'erreur, comme une greffe
{
  const o = {
    h() {
      return 1;
    },
  };
  X.after(o, 'h', () => {
    throw new Error('x');
  });
  assert.throws(() => o.h(), /x/);
}
console.log('test_ext : ok');

// 5. autour + garde qui rend une valeur, comparés à des greffes
{
  const mk = pointy => {
    const log = [],
      o = {
        s: false,
        f() {
          log.push('base');
          return 'b';
        },
      };
    if (!pointy) {
      const f0 = o.f;
      o.f = function () {
        if (this.s) {
          log.push('scalp');
          return 'sc';
        }
        return f0.apply(this, arguments);
      };
      const f1 = o.f;
      o.f = function () {
        log.push('[');
        const r = f1.apply(this, arguments);
        log.push(']');
        return r;
      };
      const f2 = o.f;
      o.f = function () {
        const r = f2.apply(this, arguments);
        log.push('a');
        return r;
      };
    } else {
      X.guard(o, 'f', function () {
        if (this.s) {
          log.push('scalp');
          return 'sc';
        }
      });
      X.around(o, 'f', function (next) {
        log.push('[');
        const r = next();
        log.push(']');
        return r;
      });
      X.after(o, 'f', function () {
        log.push('a');
      });
    }
    return { o, log };
  };
  for (const s of [false, true]) {
    const A = mk(false),
      B = mk(true);
    A.o.s = B.o.s = s;
    assert.strictEqual(B.o.f(), A.o.f());
    assert.deepStrictEqual(B.log, A.log);
  }
}
console.log('test_ext (autour) : ok');

// 6. garde qui rend une valeur, même undefined : SV.Ext.stop
{
  const o = {
    m() {
      return 'base';
    },
  };
  X.guard(o, 'm', function (x) {
    if (x === 1) return X.stop(undefined);
    if (x === 2) return X.stop(0);
  });
  assert.strictEqual(o.m(1), undefined);
  assert.strictEqual(o.m(2), 0);
  assert.strictEqual(o.m(3), 'base');
}
console.log('test_ext (stop) : ok');
