import bgMinimalistStudio from '../assets/images/bg_minimalist_studio_1795195296199.jpg';
import bgUrbanStreet from '../assets/images/bg_urban_street_1795195296468.jpg';
import bgCreativeLoft from '../assets/images/bg_creative_loft_1795195296133.jpg';
import bgGalleryPlinth from '../assets/images/bg_gallery_plinth_1795195295892.jpg';

export type BackdropId = 'obsidian' | 'minimalist' | 'urban' | 'loft' | 'gallery';

export interface BackdropSceneSpec {
  id: BackdropId;
  label: string;
  shortLabel: string;
  /** Generated 4:3 lifestyle photography URL, or null for default AssetBench dark 3D studio */
  src: string | null;
  isLight: boolean;
  lighting: {
    hemiSky: number;
    hemiGround: number;
    hemiIntensity: number;
    keyColor: number;
    keyIntensityMult: number;
    goldRimColor: number;
    goldRimIntensity: number;
    redRimColor: number;
    redRimIntensity: number;
    frontFillColor: number;
    frontFillIntensity: number;
    envIntensity: number;
    exposure: number;
  };
}

export const BACKDROP_SCENES: BackdropSceneSpec[] = [
  {
    id: 'obsidian',
    label: 'Dark Studio',
    shortLabel: 'Dark',
    src: null,
    isLight: false,
    lighting: {
      hemiSky: 0xfde68a,
      hemiGround: 0x0b101d,
      hemiIntensity: 0.68,
      keyColor: 0xfff1d6,
      keyIntensityMult: 1.0,
      goldRimColor: 0xffaa1d,
      goldRimIntensity: 17,
      redRimColor: 0xee3e38,
      redRimIntensity: 15,
      frontFillColor: 0xeef3fa,
      frontFillIntensity: 0.68,
      envIntensity: 0.72,
      exposure: 1.15,
    },
  },
  {
    id: 'minimalist',
    label: 'Minimalist Studio',
    shortLabel: 'Minimalist',
    src: bgMinimalistStudio,
    isLight: true,
    lighting: {
      hemiSky: 0xfffaf0,
      hemiGround: 0xcabca8,
      hemiIntensity: 1.12,
      keyColor: 0xfff6e5,
      keyIntensityMult: 1.08,
      goldRimColor: 0xffe8c2,
      goldRimIntensity: 6.5,
      redRimColor: 0xf4ece0,
      redRimIntensity: 5.5,
      frontFillColor: 0xfff9f2,
      frontFillIntensity: 0.84,
      envIntensity: 0.92,
      exposure: 1.08,
    },
  },
  {
    id: 'urban',
    label: 'Urban Street',
    shortLabel: 'Urban',
    src: bgUrbanStreet,
    isLight: false,
    lighting: {
      hemiSky: 0x8db6ea,
      hemiGround: 0x1c222e,
      hemiIntensity: 0.86,
      keyColor: 0xffdca8,
      keyIntensityMult: 0.96,
      goldRimColor: 0xffa438,
      goldRimIntensity: 13.5,
      redRimColor: 0x5c8fd6,
      redRimIntensity: 11.5,
      frontFillColor: 0xd9e6f7,
      frontFillIntensity: 0.62,
      envIntensity: 0.78,
      exposure: 1.1,
    },
  },
  {
    id: 'loft',
    label: 'Creative Loft',
    shortLabel: 'Loft',
    src: bgCreativeLoft,
    isLight: false,
    lighting: {
      hemiSky: 0xdcb98a,
      hemiGround: 0x161414,
      hemiIntensity: 0.82,
      keyColor: 0xffe0ad,
      keyIntensityMult: 1.0,
      goldRimColor: 0xffa832,
      goldRimIntensity: 14.5,
      redRimColor: 0x628ec0,
      redRimIntensity: 9.5,
      frontFillColor: 0xefe7dc,
      frontFillIntensity: 0.66,
      envIntensity: 0.76,
      exposure: 1.12,
    },
  },
  {
    id: 'gallery',
    label: 'Gallery Hall',
    shortLabel: 'Gallery',
    src: bgGalleryPlinth,
    isLight: true,
    lighting: {
      hemiSky: 0xfffcf5,
      hemiGround: 0xbcae98,
      hemiIntensity: 1.08,
      keyColor: 0xfffaf0,
      keyIntensityMult: 1.04,
      goldRimColor: 0xf7e7ce,
      goldRimIntensity: 6.0,
      redRimColor: 0xe6dfd3,
      redRimIntensity: 5.5,
      frontFillColor: 0xfbf8f2,
      frontFillIntensity: 0.8,
      envIntensity: 0.9,
      exposure: 1.08,
    },
  },
];

export const BACKDROP_MAP: Record<BackdropId, BackdropSceneSpec> = BACKDROP_SCENES.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<BackdropId, BackdropSceneSpec>
);
