// The same as jsx-runtime.js, for npm run dev.
import { Fragment, jsxDEV as reactJsx } from "react/jsx-dev-runtime";
import { translateProps } from "./index.js";

export { Fragment };
export const jsxDEV = (type, props, ...rest) => reactJsx(type, translateProps(type, props), ...rest);
