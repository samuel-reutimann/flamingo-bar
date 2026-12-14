export type CanvasInteraction = 'select' | 'interact';

export function parseCanvasInteraction(input: unknown): CanvasInteraction | undefined {
  if (typeof input !== 'object' || input === null) {
    return undefined;
  }
  if (!('type' in input) || input.type !== 'avb:interaction') {
    return undefined;
  }
  if ('mode' in input && (input.mode === 'select' || input.mode === 'interact')) {
    return input.mode;
  }
  return undefined;
}

export function parseCanvasNavigation(input: unknown): string | undefined {
  if (typeof input !== 'object' || input === null) {
    return undefined;
  }
  if (!('type' in input) || input.type !== 'avb:navigated') {
    return undefined;
  }
  if (!('path' in input) || typeof input.path !== 'string') {
    return undefined;
  }
  const path = input.path;
  if (!path.startsWith('/') || path.startsWith('//')) {
    return undefined;
  }
  if (/[\\\x00-\x20]/.test(path)) {
    return undefined;
  }
  return path;
}

export function parseCanvasLeaving(input: unknown): boolean {
  if (typeof input !== 'object' || input === null) {
    return false;
  }
  return 'type' in input && input.type === 'avb:leaving';
}

export interface CanvasSitePages {
  readonly base: string;
  readonly routes: readonly string[];
}

export function parseCanvasSitePages(input: unknown): CanvasSitePages | undefined {
  if (typeof input !== 'object' || input === null) {
    return undefined;
  }
  if (!('type' in input) || input.type !== 'avb:site-pages') {
    return undefined;
  }
  if (!('base' in input) || !('routes' in input) || !Array.isArray(input.routes)) {
    return undefined;
  }
  const base = input.base;
  if (typeof base !== 'string' || (base !== '' && !sitePath(base))) {
    return undefined;
  }
  const values: readonly unknown[] = input.routes;
  const routes: string[] = [];
  for (const route of values) {
    if (typeof route !== 'string' || !sitePath(route)) {
      return undefined;
    }
    routes.push(route);
  }
  return { base, routes };
}

function sitePath(value: string): boolean {
  if (!value.startsWith('/') || value.startsWith('//')) {
    return false;
  }
  return !/[\\\x00-\x20]/.test(value);
}

export function isCanvasSitePage(pathname: string, pages: CanvasSitePages): boolean {
  const relative = pages.base !== '' && (pathname === pages.base || pathname.startsWith(`${pages.base}/`)) ? pathname.slice(pages.base.length) : pathname;
  const path = trimSlash(relative);
  for (const route of pages.routes) {
    if (routePattern(trimSlash(route)).test(path)) {
      return true;
    }
  }
  return false;
}

function trimSlash(path: string): string {
  return path.replace(/\/+$/, '') || '/';
}

function routePattern(route: string): RegExp {
  const segments = route.split('/').map((segment) => {
    if (/^\[\.\.\.[^\]]+\]$/.test(segment)) {
      return '.*';
    }
    return segment
      .split(/(\[[^\]]+\])/)
      .map((part) => (/^\[[^\]]+\]$/.test(part) ? '[^/]+' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
      .join('');
  });
  return new RegExp(`^${segments.join('/')}$`.replace('/.*$', '(?:/.*)?$'));
}
