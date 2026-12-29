import { strFromU8, unzipSync } from 'fflate'
import { beforeAll, describe, expect, it } from 'vitest'
import { printerProject } from '../src/ad5x'
import { buildModel, defaultDesign, type Model } from '../src/geometry'
import { stock } from '../src/print/profiles'

let model: Model
beforeAll(async () => {
  model = await buildModel(defaultDesign('top'))
})

describe('AD5X spinning-top export', () => {
  it.each([
    ['PLA', 'Flashforge PLA Basic @FF AD5X', 'GFL99', '210', '60', '21', '1'],
    ['PETG', 'Flashforge PETG Pro @FF AD5X', 'GFG99', '265', '75', '10', '1'],
    ['TPU', 'Flashforge TPU 95A @FF AD5X', 'GFG99', '225', '45', '3.6', '0'],
  ] as const)(
    'uses the stock %s material and top process on one logical filament',
    (material, preset, id, nozzle, bed, flow, support) => {
      const files = unzipSync(printerProject(model, stock, false, material))
      const profile = JSON.parse(strFromU8(files['Metadata/project_settings.config']))
      const modelXml = strFromU8(files['3D/3dmodel.model'])
      const legacy = unzipSync(printerProject(model, stock, true))
      const legacyXml = strFromU8(legacy['3D/3dmodel.model'])
      expect(modelXml.match(/<mesh>.*?<\/mesh>/g)).toEqual(legacyXml.match(/<mesh>.*?<\/mesh>/g))
      expect(modelXml.match(/<build>.*?<\/build>/)?.[0]).toEqual(legacyXml.match(/<build>.*?<\/build>/)?.[0])
      expect(profile).toMatchObject({
        curr_bed_type: 'Textured PEI Plate',
        printer_settings_id: 'Flashforge AD5X 0.4 nozzle',
        print_settings_id: '0.20mm Standard @FF AD5X',
        filament_type: [material],
        filament_ids: [id],
        filament_settings_id: [preset],
        nozzle_temperature: [nozzle],
        textured_plate_temp: [bed],
        filament_max_volumetric_speed: [flow],
        enable_prime_tower: '0',
        enable_support: support,
        brim_width: '3',
        wall_loops: '4',
        sparse_infill_density: '40%',
        sparse_infill_pattern: 'gyroid',
      })
      const [process, ...other] = profile.different_settings_to_system
      expect(process.split(';')).toEqual(
        expect.arrayContaining([
          'enable_prime_tower',
          'enable_support',
          'brim_width',
          'wall_loops',
          'sparse_infill_density',
          'sparse_infill_pattern',
        ]),
      )
      expect(other).toEqual(['', ''])
      expect(Object.keys(files).some((name) => name.endsWith('.gcode'))).toBe(false)
    },
  )
})
