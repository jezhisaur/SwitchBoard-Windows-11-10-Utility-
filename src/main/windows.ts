import { release } from 'os'

export function windowsFeatures(build: number) {
  return { corners: build >= 22000, material: build >= 22621, modernTroubleshooting: build >= 26100 }
}

export const features = windowsFeatures(Number(release().split('.')[2]))

export function windowSize(area: { width: number; height: number }) {
  const width = Math.min(1320, area.width)
  const height = Math.min(900, area.height)
  return { width, height, minWidth: Math.min(1080, width), minHeight: Math.min(700, height) }
}
