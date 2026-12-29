<p align="center">
  <img src="logo.png" alt="TypeSkip logo" width="150">
</p>

<h1 align="center">TypeSkip</h1>

Fades out the types in your `.ts` and `.tsx` files, so you can read the code that actually runs.

![An example of how the code looks with the extension enabled](images/code.gif)

Some projects (like libraries) often combine complex types with complex runtime logic, making code hard to understand. With TypeSkip, you can temporarily forget about types and focus on your runtime code instead. Your files don't change, only how they look in Visual Studio Code.

## Installation

Install [TypeSkip](https://marketplace.visualstudio.com/items?itemName=diola.typeskip) from the Extensions Marketplace, or launch Quick Open (Ctrl+P or ⌘P), paste this and press enter:

```
ext install diola.typeskip
```

## Usage

Click "Hide types" in the status bar. Click it again to show them. Hover over it to change the opacity too.

![A demo of the status bar](images/status-bar.gif)

There are also commands to hide, show and toggle types, for the current workspace or globally. Types are hidden if either of the two is on.

![A demo of the commands](images/commands.gif)

The `typeskip.opacity` setting controls how visible the types are, from `0` (invisible) to `1` (fully visible). The default is `0.2`.

![A demo of the opacity setting](images/opacity.gif)

## Good to know

- Enums, namespaces with values in them, and the `private` in `constructor(private name: string)` stay visible, because they produce runtime code.
- While a file has syntax errors, the types that were already hidden stay hidden, and new ones wait until the code is valid.

## Acknowledgements

TypeSkip is inspired and powered by [ts-blank-space](https://bloomberg.github.io/ts-blank-space/), a type-stripping TypeScript compiler. It replaces type-specific code with spaces ("blank space"), leaving valid JavaScript code behind.

Under the hood, this extension compares the original code with the "blanked" code to find the ranges to hide.
