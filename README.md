flasync
=======

A simple helper mix-in for authors of fluent asynchronous APIs.

Writing an API with flasync
---------------------------

Writing a fluent API with flasync is done by authoring a plain
object with synchronous or asynchronous methods, following a
few simple conventions, and then wrapping it into a call to
`flasyncify`.

Methods can gain access to the object by adding a private `_this`
parameter. That parameter should not be specified on the calling
side as its value will be filled by the library.

A Flasync API behaves like a promise that can be awaited and that
returns a value.

Here's an example of a simple API that can write to the console
a text literal using the `write` method, and dump the contents of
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

Using an API built with flasync
-------------------------------

From the caller's side, the API looks and behaves like a
chainable, but asynchronous and awaitable object.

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

The `setup` method receives the API object as its only parameter.

This method should not be calling into other methods. Doing
so would result in unknown behavior and is not a supported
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

This is also the place to do cleanup from any state other than
the value that you may have been storing as private members.
If you don't cleanup what you setup, there's a possibility that
this additional state might propagate between usages of the API.
In lots of ways, this is like static state and should be avoided.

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
    delete _this.something;
    return `${_this._value.join(', ')}, and ${_this.something}`;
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

What about those `delay` calls?
-------------------------------

Some of the above samples use `await delay(0);` to introduce some async behavior into code that doesn't strictly require to be
async. This is done to keep the samples simple and readable,
but is not something you'd typically do outside of samples and
test code.

Still, the `delay` function is provided as an export of the
library.

Another semi-useful function exported by the library is
`promisify`, that takes a synchronous or asynchronous function
and wraps it into a promise so it can be awaited later.
This is not a typically useful thing to do, but it's used
internally by the library and is exported as a shortcut for
those who may find it useful.

Dependency and AI policies
--------------------------

This library has no dependency other than what JavaScript and
Node.js provide out of the box, be it at runtime or at design
time.
This is to keep things as simple as possible and to avoid the
propagation of issues from dependencies.
Nobody likes to get emails from dependabot telling you to
upgrade a library you don't even know because your test
framework depends on it through five levels of transitive
dependencies.

As for AI, I don't use it at all, as a matter of principle.
This was written by a squishy meat brain, for better or for
worse.
I also don't take AI pull requests, beyond dependabot but
there won't be any of that for this library.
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