flasync
=======

A simple helper mix-in for authors of fluent asynchronous APIs.

Writing an API with flasync
---------------------------

Writing a fluent API with flasync is done by authoring a plain
object with synchronous or asynchronous methods, following a
few simple conventions, and then wrapping it into a call to
`flasyncify`.

Here's an example of a simple API that can write a text literal
to the console using the `write` method, and dump the contents of
a file to the console:

```javascript
import flasyncify from 'flasync';
import fs from 'fs/promises';

const dump = flasyncify({
  write: text => Console.log(text),
  fromFile: async (path, _this) => {
    const text = await fs.readFile(path);
    _this.write(text);
  });
};
```

Notice how the `fromFile` method calls the synchronous write
method.

Methods that need to call other methods should do the same.
If the called method uses a private `_this` last parameter, the
caller method should pass this parameter explicitly.

The `_this` parameter should not be specified on the calling side
as its value will be filled implicitly by the library.

A Flasync API behaves like a promise that can be awaited and that
returns a value.

Using an API built with flasync
-------------------------------

From the caller's side, the API looks and behaves like a
chainable API, but asynchronous and awaitable.

Here's some sample code using the API defined in the previous
section:

```javascript
await dump
  .write('The file lipsum.txt contains:')
  .fromFile('lipsum.txt')
  .write('End of file...');
```

The output of this program looks like this:

```
The file readme.txt contains:
Lorem ipsum dolor sit amet
End of file...
```

As you can see, the output order is the same as the calling order,
despite the fact that fromFile is asynchronous, and write is not.
That means that the write calls have been transformed into
asynchronous method calls, so that they can happen in the correct
order.

Custom setup method
-------------------

The API author can optionally provide an implicit `setup`
synchronous or asynchronous method that will implicitly
get queued before any other method call.

This can be used to setup some additional or complex initial
state.

```javascript
setup: _this => {
  _this.something = "one more thing";
},
```

The `setup` method can have a single parameter that is the
API object like in the above example, or it can have additional
parameters preceding it.

If it has only the one parameter, calling the API should be
done by directly chaining method calls over the object, like so:

```javascript
const result = await apiObject
  .method1(param1, param2)
  .method2(param3);
```

If the `setup` method does take additional parameters before
`_this`, the values of those parameters should be specified
as parameters on the API object:

```javascript
const result = await apiObject(setupParam1, setupParam2)
  .method1(param1, param2)
  .method2(param3);
```

The `setup` method should not be calling into other methods.
Doing so would result in unknown behavior and is not a supported
scenario.

Providing a return value
------------------------

The methods of a Flasync object may contribute a final value to
the global promise. The initial value or seed can be provided
as an additional parameter to `flasyncify`. Methods may access
or modify the current value using `_this._value`.

```javascript
import flasyncify from 'flasync';
import fs from 'fs/promises';

const fileSizeCounter = flasyncify({
  countFileSize: async (path, _this) =>
    _this._value += await fs.statfs(path).bsize,
  countDirFileSizes: async (path, _this) => {
    for (const file in await fs.readdir(path)) {
      await _this.countFileSize(file, _this);
    }
  }
}, 0);
```

> **Note**: This is not production code. For the sake of brevity
  and clarity, no error handling and no subdirectory handling
  is presented.

The final value is what you get when you await the call chain.

```javascript
const tempTotalSize = await fileSizeCounter
  .countDirFileSizes("/temp")
  .countDirFileSizes("/tmp");
```

> **Implementation detail**: 
  When the value object is something mutable, a clone is made
  to avoid previous calls to the API from propagating to
  future ones.

The value that is returned from the async call chain doesn't
have to be the raw latest value of `_this._value`.
The API author may provide a `return` async method that does
post-processing after all the other calls have finished executing,
and return a custom value.
The return method will get the last value as its first parameter
and the API object as its second parameter.
It should return the custom value.

This is also the place to do cleanup from any state other than
the value that you may have been storing as private members.
If you don't cleanup what you setup, there's a possibility that
this additional state might propagate between usages of the API.
In lots of ways, this is like static state and should be avoided.
If the setup method systematically sets the value of those state
properties, however, they should never propagate between uses and
should not strictly speaking need to be cleaned unless they
have a potential for leaking substantial amounts of memory.

```javascript
const returningApi = flasyncify({
  setup: _this => {
    _this.something = "one more thing";
  },
  write: async (text, _this) => {
    await delay(0);
    _this._value.push(text, _this);
  },
  return: async (value, _this) => {
    await delay(0);
    const something = _this.something;
    delete _this.something;
    return `${_this._value.join(', ')}, and ${something}`;
  }
}, []);

console.log(await returningApi
  .write("one")
  .write("two")
  .write("three")
);
```

The code above will log `"one, two, three, and one more thing"`.

The `return` method should not be calling into other methods. Doing
so would result in unknown behavior and is not a supported
scenario.

Loops
-----

While the library doesn't currently offer support for asynchronous
iterables, it does offer support for looping over regular
iterables, both from the caller side and from the API author side.

Ideally, the caller shouldn't need to define their own looping
behavior: the API author should provide batching methods for
relevant scenarios.

```javascript
addMany: async (array, _this) => {
  for (const item of array) {
    _this.add(item, _this);
    await delay(0);
  }
}
```

API authors should just use regular loops like above.
The `forEach` method that is available from the caller side is
not designed for use from the API definition side.

Callers can define custom iteration behavior by calling the
`forEach` method that is added by the library on all API objects:

```javascript
const result = await api
  .forEach(
    ["fou", "barre", "base"],
    async (item, chain) => await chain.write("arr", item, chain)
  );
```

The `forEach` method takes an iterable as its first parameter,
and a function to apply on each iterated item.
The function may be asynchronous and should take two parameters:
the item and the API chain object.
The chain object parameter is useful to call other methods.
Special care should be made to include the chain object itself
as a last parameter on all calls to other methods, like API
authors have to.
This creates a small difference with the way chained method
calls are made, where that extra parameter is implicit and
should not be included.

Error handling
--------------

Errors should be thrown from methods like usual, and can be caught
with `try/catch/finally` blocks like with any awaited promise call.

```javascript
const throwingApi = flasyncify({
  throw: () => {throw new Error("Exception!");},
  increment: _this => {
    _this._value++;
  }
}, 0);

try {
  const val = await throwingApi
    .increment()
    .throw()
    .increment();
}
catch(ex) {
  // ... do something with the exception
}
finally {
  // Put code that should always run here.
}
```

Do not re-use, always await
---------------------------

A flasyncified API can and should be re-used since that minimizes
the cost of constructing the chainable object from the API
specification. Its offshoots should not be copied and held onto.
They are designed to be immediately awaited and then disposed of.
The promises that get created as you call methods should not be
stored. They are intermediary promises and implementation details.

In other words, do this:

```javascript
const result = await chainableApi("foo")
  .doSomething(a)
  .doSomethingElse(b, c);
```

But never do this:
```javascript
const promise = chainableApi("foo")
  .doSomething(a)
  .doSomethingElse(b, c);
// No matter what you do after this with `promise` is unsupported
// and I cannot tell you what will happen. Probably weird and bad
// things.
```

What about those `delay` calls?
-------------------------------

Some of the above samples use `await delay(0);` to introduce some async behavior into code that doesn't strictly need to be
async. This is done to keep the samples simple and readable,
but is not something you'd typically do outside of samples and
test code.

Such delays can however yield control strategically and achieve
something like collaborative multitasking, which can be useful
when doing heavy computations in an environment such as Node,
that is heavily asynchronous and mostly single-threaded.

The `delay` function is provided as an export of the library.

Another semi-useful function exported by the library is
`promisify`, that takes a synchronous or asynchronous function
and wraps it into a promise so it can be awaited later.
This is not a typically useful thing to do, but it's used
internally by the library and is exported as a shortcut for
those who may find it useful.

All together now!
-----------------

Following is an example using all of the above techniques at
once.

```javascript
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
```

The value of concatenated produced by this code is
`"[ baz seed foo one two three bar [four] [five] ]"`.

Dependency and AI policies
--------------------------

This library has no dependency other than what JavaScript and
Node.js provide out of the box, be it at runtime or at design
time.
This is to keep things as simple as possible and to avoid the
propagation of issues from dependencies.
Nobody likes to get emails from dependabot telling you to
upgrade a library you didn't even know you were using because
your test framework depends on it through five levels of
transitive dependencies.

As for AI, I don't use it at all, as a matter of principle.
This was written by a squishy meat brain, for better or for
worse.
I also don't take AI pull requests.
If a bot makes a good suggestion as a pull request, which can
happen, I'll take the idea and rewrite the code myself.

Blog posts about this library
-----------------------------

These blog posts were written about the first version of this
library and provide some insights about why it exists and
explain some of the original design choices.

1. [API Requirements](https://web.archive.org/web/20261114182122/https://weblogs.asp.net/bleroy/fluent-asynchronous-api-1-api-requirements/)
2. [Building an API](https://web.archive.org/web/20261114182122/https://weblogs.asp.net/bleroy/fluent-asynchronous-api-2-building-an-api)
3. [The helper library](https://web.archive.org/web/20261114182122/https://weblogs.asp.net/bleroy/fluent-asynchronous-api-3-the-helper-library)
4. [Nope, Q won't work](https://web.archive.org/web/20261114182122/https://weblogs.asp.net/bleroy/fluent-asynchronous-api-4-nope-q-won%E2%80%99t-work)
5. [Internally calling methods](https://web.archive.org/web/20261114182122/https://weblogs.asp.net/bleroy/fluent-asynchronous-api-5-internally-calling-methods)
6. [Recursive calls](https://web.archive.org/web/20261114182122/https://weblogs.asp.net/bleroy/fluent-asynchronous-api-6-recursive-tail-calls)