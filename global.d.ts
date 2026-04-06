// Allow importing CSS files (handled by Next.js / webpack)
declare module "*.css" {
  const content: Record<string, string>;
  export default content;
}
