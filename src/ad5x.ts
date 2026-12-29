import { isStock, type Printer } from './print/profiles'
import stock from './ad5x-profile.json'
import { unzipSync, zipSync, strFromU8, strToU8 } from 'fflate'
import { export3mf, type Model } from './geometry'
const xml = (text: string) =>
  text.replace(
    /[<>&"']/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' })[c]!,
  )
const meta = (k: string, v: string | number) => '<metadata key="' + k + '" value="' + xml(String(v)) + '"/>'

export type TopMaterial = keyof typeof stock.topMaterials

// Flash Studio reads logical filament IDs from the part metadata. The standard
// 3MF material colors alone are insufficient. Physical IFS slots stay unassigned.
export function ad5xProject(model: Model, single = false, topMaterial?: TopMaterial) {
  if (single || topMaterial) model = oneColor(model, topMaterial ? model.design.name : undefined)
  const files = unzipSync(export3mf(model))
  const colors = [...new Set(model.parts.map((p) => p.color.toUpperCase()))]
  if (colors.length > 4 || !colors.length) throw Error('Choose one to four colors for an AD5X project.')
  const assembly = model.parts.length + 2
  const key = '3D/3dmodel.model'
  const text = strFromU8(files[key])
  const decorated = text
    .replace('<model unit=', '<model xmlns:BambuStudio="http://schemas.bambulab.com/package/2021" unit=')
    .replace(
      '<resources>',
      '<metadata name="Application">Kaleb3DWork</metadata><metadata name="BambuStudio:3mfVersion">1</metadata><resources>',
    )
    .replace(
      '<item objectid="' + assembly + '"/>',
      '<item objectid="' + assembly + '" transform="1 0 0 0 1 0 0 0 1 110 110 0" printable="1"/>',
    )
  if (!decorated.includes('110 110 0" printable="1"')) throw Error('3MF assembly is missing.')
  files[key] = strToU8(decorated)
  const parts = model.parts
    .map((p, i) => {
      const slot = colors.indexOf(p.color.toUpperCase())
      const label = topMaterial ? p.name : 'Color ' + (slot + 1) + ' · ' + colors[slot]
      return (
        '<part id="' +
        (i + 2) +
        '" subtype="normal_part">' +
        meta('name', label) +
        meta('extruder', slot + 1) +
        meta('matrix', '1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1') +
        '<mesh_stat face_count="' +
        p.geometry.getIndex()!.count / 3 +
        '"/></part>'
      )
    })
    .join('')
  const config =
    '<?xml version="1.0" encoding="UTF-8"?><config><object id="' +
    assembly +
    '">' +
    meta('name', model.design.name) +
    meta('extruder', 1) +
    parts +
    '</object><plate>' +
    meta('plater_id', 1) +
    meta('plater_name', 'Kaleb3DWork') +
    '<model_instance>' +
    meta('object_id', assembly) +
    meta('instance_id', 0) +
    meta('identify_id', 101) +
    '</model_instance></plate></config>'
  files['Metadata/model_settings.config'] = strToU8(config)
  // Preserve the manufacturer's stock printer and material macros as preset data.
  // This editable file contains no sliced plate, device address or print job.
  const count = colors.length
  const material = topMaterial ? stock.topMaterials[topMaterial] : stock.topMaterials.PLA
  const filament = material.settings ?? stock.filament
  const stockMaterials = Object.fromEntries(
    Object.entries(filament).map(([k, v]) => [
      k,
      Array.isArray(v) && v.length === 1 ? colors.map(() => v[0]) : v,
    ]),
  )
  const processChanges = {
    brim_type: ['top', 'robot'].includes(model.design.kind) ? 'outer_only' : 'auto_brim',
    enable_prime_tower: colors.length > 1 ? '1' : '0',
    enable_support: ['robot', 'custom', 'rocket'].includes(model.design.kind) ? '1' : '0',
    support_type: 'tree(auto)',
    ...(topMaterial && {
      brim_type: topMaterial === 'TPU' ? 'auto_brim' : 'outer_only',
      brim_width: '3',
      enable_support: topMaterial === 'TPU' ? '0' : '1',
      only_one_wall_top: '0',
      outer_wall_speed: '60',
      sparse_infill_density: '40%',
      sparse_infill_pattern: 'gyroid',
      support_on_build_plate_only: '1',
      wall_loops: '4',
    }),
  }
  const profile = {
    ...stock.machine,
    ...stock.process,
    ...stockMaterials,
    ...processChanges,
    ...(topMaterial && { curr_bed_type: 'Textured PEI Plate' }),
    inherits_group: Array(count + 2).fill(''),
    // Flash Studio's desktop importer restores unlisted process fields from the
    // stock preset. The first entry contains overrides, followed by one entry
    // per filament and a printer entry. An empty list loses support on import.
    different_settings_to_system: [
      Object.keys(processChanges).join(';'),
      ...Array(count + 1).fill(''),
    ],
    printer_extruder_id: ['1'],
    printer_extruder_variant: ['Direct Drive Standard'],
    physical_extruder_map: ['0'],
    print_extruder_id: ['1'],
    print_extruder_variant: ['Direct Drive Standard'],
    default_filament_colour: colors,
    extruder_colour: colors,
    filament_ids: colors.map(() => material.id),
    filament_diameter: colors.map(() => '1.75'),
    filament_map_mode: 'Auto For Flush',
    single_extruder_multi_material: '1',
    flush_multiplier: ['1'],
    flush_volumes_vector: colors.flatMap(() => ['140', '140']),
    flush_volumes_matrix: colors.flatMap((_, i) => colors.map((_, j) => (i === j ? '0' : '280'))),
    wipe_tower_x: ['165'],
    wipe_tower_y: ['165'],
    printer_settings_id: 'Flashforge AD5X 0.4 nozzle',
    printer_model: 'Flashforge AD5X',
    print_settings_id: '0.20mm Standard @FF AD5X',
    printer_variant: '0.4',
    nozzle_diameter: ['0.4'],
    filament_settings_id: colors.map(() => filament.filament_settings_id[0]),
    filament_colour: colors,
    filament_type: colors.map(() => filament.filament_type[0]),
    filament_map: colors.map(() => '1'),
    filament_self_index: colors.map((_, i) => String(i + 1)),
    printable_area: ['0x0', '220x0', '220x220', '0x220'],
    printable_height: '220',
  }
  files['Metadata/project_settings.config'] = strToU8(JSON.stringify(profile))
  return zipSync(files, { level: 5 })
}

function oneColor(model: Model, name = 'One-color test'): Model {
  const color = model.design.color as `#${string}`
  return {
    ...model,
    parts: model.stlSolid
      ? [{ geometry: model.stlSolid, name, color }]
      : model.parts.map((p) => ({ ...p, color })),
  }
}

export function printerProject(model: Model, printer: Printer, single = false, topMaterial?: TopMaterial) {
  return isStock(printer)
    ? ad5xProject(model, single, topMaterial)
    : export3mf(single ? oneColor(model) : model, true)
}
