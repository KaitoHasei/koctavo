export { forEditing, forStoring } from './endings.ts'
export { findLinks, followRewriting, isLinkable, type NoteLink, retarget } from './links.ts'
export {
  folded,
  folderOf,
  foldersAbove,
  freeName,
  freeTitle,
  isInside,
  isNote,
  movedAlong,
  nameProblem,
  type NameProblem,
  notePath,
  titleFrom,
  titleOf,
  usableName,
} from './names.ts'
export { type Edit, type Found, type Graph, NoteIndex } from './note-index.ts'
export {
  isPicture,
  isTooLarge,
  pictureFinder,
  pictureFor,
  pictureTitle,
  renamedPicture,
  titleForPicture,
} from './pictures.ts'
export { matches } from './search.ts'
export {
  type Alignment,
  cellText,
  changeTable,
  offsetInTable,
  placeInTable,
  readTable,
  type TableAction,
  type TableChange,
  writeCell,
} from './tables.ts'
export { findUnderlines, UNDERLINE, type Underline } from './underlines.ts'
