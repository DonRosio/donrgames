import type { CSSProperties } from 'react';

/** Style made of CSS custom properties: colours that come from the data, used by the CSS module. */
export const colorVars = (vars: Record<`--${string}`, string>) => vars as CSSProperties;
