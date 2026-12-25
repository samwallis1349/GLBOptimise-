import { SampleMapInfo } from '../types/animator';

export const SAMPLE_MAPS: SampleMapInfo[] = [
  {
    id: 'village',
    name: 'Millbrook Valley',
    subtitle: 'Waterfall, river, timber cottages & stone bridge',
    url: './src/assets/images/sample_village_map_1797947049692.jpg',
    defaultPresetId: 'peaceful-village',
  },
  {
    id: 'harbor-bridge-30',
    name: '30° Harbor Bridge (Test Map)',
    subtitle: 'True 30° iso bridge, cyan crystals, waterfall, bay, lanterns & cottages',
    url: './src/assets/images/iso30_harbor_test_map_1797948199151.jpg',
    defaultPresetId: 'peaceful-village',
  },
  {
    id: 'enchanted',
    name: 'Eldergrove Sanctuary',
    subtitle: 'Mossy ruins, turquoise pond, waterfall & twilight sky',
    url: './src/assets/images/sample_enchanted_map_1797947051144.jpg',
    defaultPresetId: 'enchanted-forest',
  },
  {
    id: 'cyberpunk',
    name: 'Sector 9 Canal',
    subtitle: 'Neon towers, wet streets, rooftop steam & night canal',
    url: './src/assets/images/sample_cyberpunk_map_1797947050886.jpg',
    defaultPresetId: 'cyberpunk-city',
  },
];
