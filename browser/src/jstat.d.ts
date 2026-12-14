declare module "jstat" {
  const stats: { studentt: { cdf(t: number, df: number): number } };
  export default stats;
}
