export const githubURL = "https://github.com/0atxl/faintly";

export const hostedPagePaths = {
  about: "/about",
  privacy: "/privacy",
  terms: "/terms",
} as const;

export type HostedPage = keyof typeof hostedPagePaths;

const hostedPagesByPath = new Map<string, HostedPage>(
  Object.entries(hostedPagePaths).map(([page, path]) => [
    path,
    page as HostedPage,
  ]),
);

export function hostedPageFromPath(pathname: string): HostedPage | undefined {
  return hostedPagesByPath.get(pathname);
}
