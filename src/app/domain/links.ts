import { simplify } from './entry-search';
import { FolderDraft, laterThan, LinkDraft, LinkFolder, VaultContent, VaultLink } from './vault-content';

type Item = VaultLink | LinkFolder;

/** Des liens et des dossiers, avec leur contenu. */
export interface LinkSelection {
  readonly links: readonly VaultLink[];
  readonly folders: readonly LinkFolder[];
}

export interface FolderChoice {
  readonly folder: LinkFolder;
  /** 1 à la racine du menu. */
  readonly depth: number;
}

export function saveLink(
  content: VaultContent,
  id: string,
  draft: LinkDraft,
  now: string,
): VaultContent {
  const previous = content.links.find((link) => link.id === id);
  const link = { ...draft, id, updatedAt: laterThan(previous?.updatedAt, now) };
  return { ...content, links: [...content.links.filter((item) => item.id !== id), link] };
}

export function saveFolder(
  content: VaultContent,
  id: string,
  draft: FolderDraft,
  now: string,
): VaultContent {
  const previous = content.folders.find((folder) => folder.id === id);
  const folder = { ...draft, id, updatedAt: laterThan(previous?.updatedAt, now) };
  return { ...content, folders: [...content.folders.filter((item) => item.id !== id), folder] };
}

/** Supprime une sélection, en laissant la même marque datée que pour une entrée. */
export function deleteLinks(content: VaultContent, removed: LinkSelection, now: string): VaultContent {
  const items: Item[] = [...removed.links, ...removed.folders];
  const ids = new Set(items.map((item) => item.id));
  const marks = items.map((item) => ({ id: item.id, deletedAt: laterThan(item.updatedAt, now) }));
  return {
    ...content,
    links: content.links.filter((link) => !ids.has(link.id)),
    folders: content.folders.filter((folder) => !ids.has(folder.id)),
    deletions: [...content.deletions.filter((item) => !ids.has(item.id)), ...marks],
  };
}

/** Annule une suppression. La nouvelle date fait gagner chaque élément sur sa suppression déjà envoyée. */
export function restoreLinks(
  content: VaultContent,
  { links, folders }: LinkSelection,
  now: string,
): VaultContent {
  const ids = new Set([...links, ...folders].map((item) => item.id));
  const deletedAt = new Map(content.deletions.map((item) => [item.id, item.deletedAt]));
  const renew = <T extends Item>(item: T): T => ({
    ...item,
    updatedAt: laterThan(deletedAt.get(item.id), now),
  });
  return {
    ...content,
    links: [...content.links.filter((link) => !ids.has(link.id)), ...links.map(renew)],
    folders: [...content.folders.filter((folder) => !ids.has(folder.id)), ...folders.map(renew)],
    deletions: content.deletions.filter((item) => !ids.has(item.id)),
  };
}

/**
 * Rangement des liens. Deux appareils modifiés séparément peuvent laisser un élément dans un dossier
 * supprimé, ou deux dossiers l'un dans l'autre : l'élément revient alors à la racine et compte comme
 * protégé, car son ancien dossier l'était peut-être.
 */
export class LinkTree {
  private readonly folders: ReadonlyMap<string, LinkFolder>;
  private readonly links: readonly VaultLink[];

  constructor({ links, folders }: LinkSelection) {
    this.links = links;
    this.folders = new Map(folders.map((folder) => [folder.id, folder]));
  }

  folder(id: string | null) {
    return id === null ? undefined : this.folders.get(id);
  }

  link(id: string) {
    return this.links.find((link) => link.id === id);
  }

  /** Dossiers qui contiennent l'élément, du plus haut au plus proche. */
  path(item: Item): LinkFolder[] {
    const parent = this.parentOf(item);
    return parent ? [...this.path(parent), parent] : [];
  }

  /** Vrai si la protection vient d'un dossier : même le nom de l'élément doit être masqué. */
  isSheltered(item: Item) {
    const path = this.path(item);
    return path.some((folder) => folder.locked) || [...path, item].some((one) => this.isLost(one));
  }

  /** Rangement à proposer dans un formulaire. Un élément égaré reste protégé tant qu'on ne choisit pas. */
  placeOf(item: Item) {
    return {
      folderId: this.parentOf(item)?.id ?? null,
      locked: item.locked || this.isLost(item),
    };
  }

  isProtected(item: Item) {
    return item.locked || this.isSheltered(item);
  }

  hasProtected() {
    return [...this.folders.values(), ...this.links].some((item) => this.isProtected(item));
  }

  foldersIn(id: string | null) {
    return [...this.folders.values()]
      .filter((folder) => (this.parentOf(folder)?.id ?? null) === id)
      .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
  }

  linksIn(id: string | null) {
    return this.links
      .filter((link) => (this.parentOf(link)?.id ?? null) === id)
      .sort((a, b) => a.title.localeCompare(b.title, 'fr'));
  }

  /** Le dossier et tout ce qu'il contient. */
  select(folder: LinkFolder): LinkSelection {
    const inside = (item: Item) => this.path(item).includes(folder);
    return {
      links: this.links.filter(inside),
      folders: [folder, ...[...this.folders.values()].filter(inside)],
    };
  }

  /** Dossiers où ranger un élément, dans l'ordre du menu. `excluded` et son contenu n'y sont pas. */
  choices(showProtected: boolean, excluded?: LinkFolder): FolderChoice[] {
    const list = (id: string | null, depth: number): FolderChoice[] =>
      this.foldersIn(id)
        .filter((folder) => folder !== excluded && (showProtected || !this.isSheltered(folder)))
        .flatMap((folder) => [{ folder, depth }, ...list(folder.id, depth + 1)]);
    return list(null, 1);
  }

  /** Cherche dans les titres, adresses, notes et noms de dossier, sans tenir compte des accents. */
  search(query: string, showProtected: boolean): LinkSelection {
    const text = simplify(query.trim());
    const matches = (...fields: string[]) => fields.some((field) => simplify(field).includes(text));
    return {
      folders: [...this.folders.values()]
        .filter((folder) => matches(folder.name) && (showProtected || !this.isSheltered(folder)))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr')),
      links: this.links
        .filter((link) => matches(link.title, link.url, link.note))
        .filter((link) => showProtected || !this.isProtected(link))
        .sort((a, b) => a.title.localeCompare(b.title, 'fr')),
    };
  }

  private parentOf(item: Item) {
    return this.isLost(item) ? undefined : this.folder(item.folderId);
  }

  private isLost(item: Item) {
    if (item.folderId === null) return false;
    const seen = new Set<string>();
    let folder = this.folders.get(item.folderId);
    if (!folder) return true;
    // Un seul dossier d'une boucle revient à la racine, le même sur tous les appareils.
    while (folder && !seen.has(folder.id)) {
      seen.add(folder.id);
      if (folder.id === item.id) return [...seen].every((id) => item.id <= id);
      folder = this.folder(folder.folderId);
    }
    return false;
  }
}
