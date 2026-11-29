export function isGuidePath(pathname: string): boolean {
  return /\/guide\/?$/.test(pathname);
}

export function guidePathForPlanner(pathname: string): string {
  const directory = pathname.endsWith('/index.html')
    ? pathname.slice(0, -'index.html'.length)
    : pathname.endsWith('/') ? pathname : `${pathname}/`;
  return `${directory}guide`;
}

export function plannerPathForGuide(pathname: string): string {
  return pathname.replace(/\/guide\/?$/, '/') || '/';
}