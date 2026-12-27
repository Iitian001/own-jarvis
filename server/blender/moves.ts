/** The steps an order in Blender is made of. Only our own code makes them, from a fixed list of entries, checked numbers and checked names. */
export type Move =
  /** An entry of Blender's menus, found by its exact name. then: the keys for the tool it starts. see: "name" = Blender must show it as its last step; "nothing" = the picture need not change. slow: how long it may work. */
  | { do: 'menu'; path: string[]; then?: string[]; see?: 'name' | 'nothing'; slow?: number }
  | { do: 'keys'; keys: string[]; say: string; see?: 'nothing'; none?: string }
  | { do: 'play'; on: boolean }
  /** A number in the panel on the right. */ | { do: 'field'; name: string; value: string }
  /** A colour in the panel on the right, as six letters. */ | { do: 'paint'; name: string; hex: string }
  | { do: 'save'; name: string };
