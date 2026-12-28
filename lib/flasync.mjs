// Flasync Fluent Asynchronous API Helper
// (c) 2014-2026 Bertrand Le Roy, under MIT
// See LICENSE.txt for licensing details.
// Designed and written 100% by a squishy brain
// Look, Ma, no dependencies!

export const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

export function promisify(lambda) {
  return Promise.resolve().then(async () => await lambda());
}

const UNINITIALIZED = 0;
const INITIALIZED = 1;

export default function flasyncify(thing, initialValue) {
  const initialValueClone = structuredClone(initialValue);
  let flasyncThing;
  if (thing.setup && thing.setup.length > 1) {
    flasyncThing = (...args) => {
      flasyncThing._value = thing._value = structuredClone(initialValueClone);
      thing.setup.call(thing, ...args, thing);
      flasyncThing._state = INITIALIZED;
      return flasyncThing;
    };
  } else {
    flasyncThing = {...thing};
  }
     
  flasyncThing._queue = [];
  flasyncThing._state = UNINITIALIZED;
  for (const memberName in thing) {
    const member = thing[memberName];
    if (typeof member === 'function') {
      flasyncThing[memberName] = (...args) => {
        // Lazy setup on first member call
        if (flasyncThing._state === UNINITIALIZED) {
          // If there's a setup method, queue it
          if (thing.setup) {
            flasyncThing._queue.push(thing.setup.bind(thing, thing));
          }
          // Otherwise just initialize the value
          else {
            // Clone the initial value to prevent the value of a previous
            // call from propagating to future ones.
            flasyncThing._value = thing._value = structuredClone(initialValueClone);
          }
          flasyncThing._state = INITIALIZED;
        }
        // Queue the bound member
        flasyncThing._queue.push(member.bind(thing, ...args, thing));
        return flasyncThing;
      };
    }
  }
  flasyncThing.forEach = (array, lambda) => {
    for (const item of array) {
      flasyncThing._queue.push(lambda.bind(thing, item, thing));
    }
    return flasyncThing;
  };
  flasyncThing.then = async (onFulfilled, onRejected) => {
    try {
      for (const task of flasyncThing._queue) {
        await promisify(task);
      }
      // If there's a return method, call it and use its return as the value
      if (thing.return) {
        thing._value = await thing.return(thing._value, thing);
      }
      onFulfilled(thing._value);
    }
    catch(e) {
      onRejected(e);
    }
    finally {
      flasyncThing._queue = [];
      flasyncThing._state = UNINITIALIZED;
    }
  };
  return flasyncThing;
}
