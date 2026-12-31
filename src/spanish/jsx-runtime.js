// The build sends every piece of every page through here. See index.js.
import { Fragment, jsx as reactJsx, jsxs as reactJsxs } from "react/jsx-runtime";
import { translateProps } from "./index.js";

export { Fragment };
export const jsx = (type, props, key) => reactJsx(type, translateProps(type, props), key);
export const jsxs = (type, props, key) => reactJsxs(type, translateProps(type, props), key);
