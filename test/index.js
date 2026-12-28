// Flasync Fluent Asynchronous API Helper test suite
// (c) 2014-2026 Bertrand Le Roy, under MIT
// See LICENSE.txt for licensing details.
// Designed and written 100% by a squishy brain
// Look, Ma, no dependencies!

import {default as flasyncify, promisify, delay} from '../lib/flasync.mjs';
import assert from 'node:assert/strict';
import {describe, it} from 'node:test';

describe('Promise', async () => {
  it('can be built from a promisified Lambda, awaited and access closure', async () => {
    let steps = [];
    await promisify(() => steps.push(1))
      .then(() => steps.push(2))
      .finally(() => steps.push(3));
    assert.deepEqual(steps, [1, 2, 3]);
  });

  it('can be built from promisified async functions, awaited and access closure', async () => {
    let steps = [];
    await promisify(async () => {
      await delay(0);
      steps.push(1);
    })
      .then(async () => {
        await delay(0);
        steps.push(2);
      })
      .finally(async () => {
        await delay(0);
        steps.push(3);
      });
    assert.deepEqual(steps, [1, 2, 3]);
  });

  // Skipping this as it actually doesn't work, *this* is undefined inside
  // the Lambda, even though it has been bound, which shows that
  // *Promise.prototype.then* and await strip the context from the callback.
  it('can be bound to a closure object', {skip: true}, async () => {
    const thing = [];
    await promisify(((a, b) => {
      this.push(a);
      this.push(b);
    }).bind(thing, 1, 2));
    assert.deepEqual(thing, [1, 2]);
  });

  it('can be bound to parameters', async () => {
    const thing = [];
    await promisify(((a, b, _this) => {
      _this.push(a);
      _this.push(b);
    }).bind(undefined, 1, 2, thing));
    assert.deepEqual(thing, [1, 2]);
  });

  it('can catch exceptions, that interrupt the flow', async () => {
    let error;
    let finallyCalled = false;
    let thenCalled = false;
    await promisify(() => {throw new Error("Oops!");})
      .then(() => {thenCalled = true;})
      .catch(reason => {error = reason;})
      .finally(() => {finallyCalled = true;});
    assert.equal(error.message, "Oops!");
    assert.ok(!thenCalled);
    assert.ok(finallyCalled);
  });

  it('executes a mix of sync and async functions in the specified order', async() => {
    let result = [];
    await promisify(async () => {
        await delay(0);
        result.push(0);
    });
    await promisify(() => result.push(1));
    await promisify(async () => {
        await delay(0);
        result.push(2);
    });
    await promisify(() => result.push(3));
    assert.deepEqual(result, [0, 1, 2, 3]);
  });
});

describe('Flasync Fluent Async API helper', function() {
  // Build an API using the library
  const api = flasyncify({
      setup: _this => _this._value = [],
      writeSync: (label, text, _this) => {
        _this._value.push(label + ':' + text)
      },
      write: async (label, text, _this) => {
        await delay(0);
        _this.writeSync(label, text, _this);
      },
      writeToken: async (label, text, _this) => {
        await delay(0);
        await _this.write(label, '[' + text + ']', _this);
      }
    });

  it('behaves as a promise once flasyncified', async () => {
    const output = await api
      .write('barre', 'bar')
      .writeToken('base', 'baz')
      .writeSync('cinq', 'sync');
    assert.deepEqual(output, ["barre:bar","base:[baz]","cinq:sync"]);
  });

  it('behaves when only synchronous methods are called', async () => {
    const output = await api
      .writeSync('fou', 'foo')
      .writeSync('barre', 'bar')
      .writeSync('base', 'baz');

    assert.deepEqual(output, ['fou:foo', 'barre:bar', 'base:baz']);
  });

  it('preserves call order even for synchronous methods called after an asynchronous one', async () => {
    const output = await api
      .writeSync('fou', 'foo')
      .write('barre', 'bar')
      .writeSync('base', 'baz');
    assert.deepEqual(output, ['fou:foo', 'barre:bar', 'base:baz']);
  });

  it('can be called multiple times when a setup method is provided', async () => {
    const output1 = await api.write('fou', 'foo');
    const output2 = await api
      .writeSync('barre', 'bar')
      .write('base', 'baz');
    assert.deepEqual(output1, ['fou:foo']);
    assert.deepEqual(output2, ['barre:bar', 'base:baz']);
  });

  it('can be called multiple times when a mutable initial value is provided', async () => {
    const api = flasyncify({
      write: async (label, text, _this) => {
        await delay(0);
        _this._value.push(label + ':' + text);
      }
    }, []);
    const output1 = await api.write('fou', 'foo');
    const output2 = await api
      .write('barre', 'bar')
      .write('base', 'baz');
    assert.deepEqual(output1, ['fou:foo']);
    assert.deepEqual(output2, ['barre:bar', 'base:baz']);
  });

  it('can handle exceptions and suspend execution', async () => {
    let caught = false;
    let finallyHit = false;
    let highest = 0;
    let val = -1;

    const throwingApi = flasyncify({
      throw: () => {throw new Error("Exception!");},
      increment: _this => {
        _this._value++;
        highest = _this._value;
      }
    }, 0);

    try {
      val = await throwingApi
        .increment()
        .throw()
        .increment();
    }
    catch(ex) {
      caught = true;
    }
    finally {
      finallyHit = true;
    }

    assert.ok(caught);
    assert.ok(finallyHit);
    assert.equal(val, -1); // A value is never retrieved because an exception was thrown
    assert.equal(highest, 1); // But highest received the value after the one time increment was called
  });

  it('can do async post processing of the value in a return method', async () => {
    const returningApi = flasyncify({
      setup: _this => {
        _this._value = [];
        _this.something = "one more thing";
      },
      writeSync: (label, text, _this) => {
        _this._value.push(label + ':' + text)
      },
      write: async (label, text, _this) => {
        await delay(0);
        _this.writeSync(label, text, _this);
      },
      return: async (value, _this) => {
        await delay(0);
        return `[${_this._value.join(', ')}], ${_this.something}`;
      }
    });

    const processedValue = await returningApi
      .write('fou', 'foo')
      .write('barre', 'bar');
    
    assert.equal(processedValue, "[fou:foo, barre:bar], one more thing");
  });

  it('can call setup with parameters', async () => {
    const apiWithSetupParameters = flasyncify({
      setup: (a, b, _this) => {
        _this.a = a;
        _this.b = b;
      },
      add: (text, _this) => _this._value.push(text),
      return: (value, _this) => {
        const result = [_this.a, ..._this._value, _this.b].join(' ');
        delete _this.a;
        delete _this.b;
        return result;
      }
    }, []);

    const result = await apiWithSetupParameters("hello", "goodbye")
      .add("bonjour")
      .add("au revoir");

    assert.equal(result, "hello bonjour au revoir goodbye");
  });

  it('can loop over an array from an API method', async () => {
    const looping = flasyncify({
      add: (str, _this) => _this._value.push(str),
      addMany: async (array, _this) => {
        for (const item of array) {
          _this.add(item, _this);
          await delay(0);
        }
      }
    }, []);

    function* enumerable() {
      yield "foo";
      yield "bar";
      yield "baz";
    }

    const result = await looping
      .add("prefix")
      .addMany(["fou", "barre", "base"])
      .addMany(enumerable())
      .add("post");

    assert.deepEqual(result, [
      "prefix",
      "fou",
      "barre",
      "base",
      "foo",
      "bar",
      "baz",
      "post",
    ]);
  });

  it('can loop over an array from the calling side', async () => {
    function* enumerable() {
      yield "foo";
      yield "bar";
      yield "baz";
    }

    const result = await api
      .write("pre", "prefix")
      .forEach(
        ["fou", "barre", "base"],
        async (item, chain) => await chain.write("arr", item, chain)
      )
      .forEach(
        enumerable(),
        async (item, chain) => await chain.write("enum", item, chain)
      )
      .write("post", "post");

    assert.deepEqual(result, [
      "pre:prefix",
      "arr:fou",
      "arr:barre",
      "arr:base",
      "enum:foo",
      "enum:bar",
      "enum:baz",
      "post:post",
    ]);
  });

  it('can do all the things', async () => {
    const stringBuilder = flasyncify({
      setup: (seed, separator, prefix, postfix, _this) => {
        if (seed) _this._value = [seed];
        _this.separator = separator;
        _this.prefix = prefix;
        _this.postfix = postfix;
      },
      append: async (str, _this) => {
        _this._value.push(str);
        await delay(0);
      },
      appendMany: async (array, _this) => {
        for (const item of array) {
          await _this.append(item, _this);
        }
      },
      prepend: async (str, _this) => {
        _this._value.unshift(str);
        await delay(0);
      },
      return: (value, _this) => {
        return [_this.prefix, ...value, _this.postfix]
          .join(_this.separator);
      }
    }, []);

    const concatenated = await stringBuilder("seed", " ", "[", "]")
      .append("foo")
      .appendMany(["one", "two", "three"])
      .append("bar")
      .forEach(["four", "five"], async (item, chain) => {
        await chain.append(`[${item}]`, chain);
      })
      .prepend("baz");
    
    assert.equal(concatenated, "[ baz seed foo one two three bar [four] [five] ]");
  });
});