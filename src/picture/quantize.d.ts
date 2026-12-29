declare module '@lokesh.dhakar/quantize' {
  type RGB = [number, number, number]
  export default function quantize(colors: RGB[], maxColors: number): { palette(): RGB[] } | false | undefined
}
