import { Component, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import { deleteLinks, LinkSelection, LinkTree, restoreLinks } from '../../domain/links';
import { plural } from '../../domain/plural';
import { LinkFolder, VaultContent, VaultLink } from '../../domain/vault-content';
import { describeError } from '../../domain/vault-error';
import { hostOf } from '../../domain/web-address';
import { Icon } from '../../shared/icon';
import { FolderForm } from './folder-form';
import { ImportDialog } from './import-dialog';
import { LinkForm } from './link-form';
import { LinkGuard } from './link-guard';
import { LinkSheet } from './link-sheet';
import { RevealDialog } from './reveal-dialog';

/** Fenêtre ouverte. Un formulaire sans `id` crée un élément. */
type View =
  | { readonly kind: 'link' | 'link-form' | 'folder-form'; readonly id?: string }
  | { readonly kind: 'import' }
  /** `then` est ce que l'on voulait faire avant de devoir entrer le mot de passe. */
  | { readonly kind: 'reveal'; readonly then?: () => void };

@Component({
  selector: 'vault-links-page',
  imports: [RouterLink, Icon, LinkSheet, LinkForm, FolderForm, ImportDialog, RevealDialog],
  providers: [LinkGuard],
  templateUrl: './links-page.component.html',
})
export class LinksPage {
  protected readonly guard = inject(LinkGuard);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);
  private readonly router = inject(Router);
  private readonly address = toSignal(inject(ActivatedRoute).queryParamMap, { requireSync: true });

  protected readonly plural = plural;
  protected readonly hostOf = hostOf;
  protected readonly tree = computed(() => new LinkTree(this.session.content()));
  /** Dossier ouvert, ou rien à la racine. */
  protected readonly folder = computed(() => this.tree().folder(this.address().get('dossier')));
  protected readonly folderId = computed(() => this.folder()?.id ?? null);
  protected readonly path = computed(() => {
    const folder = this.folder();
    return folder ? this.tree().path(folder) : [];
  });
  /** Vrai si le dossier ouvert attend le mot de passe maître. */
  protected readonly closed = computed(() => {
    const folder = this.folder();
    return !!folder && this.isHidden(folder);
  });

  protected readonly query = linkedSignal({ source: this.folderId, computation: () => '' });
  protected readonly searching = computed(() => this.query().trim() !== '');
  /** Ce que la liste montre. Les liens masqués sont comptés à part, sans leur titre. */
  protected readonly shown = computed(() => {
    const visible = this.guard.visible();
    if (this.searching()) return { ...this.tree().search(this.query(), visible), hidden: [] };
    const links = this.tree().linksIn(this.folderId());
    return {
      folders: this.tree().foldersIn(this.folderId()),
      links: links.filter((link) => !this.isHidden(link)),
      // À la fin : leur place alphabétique trahirait leur titre.
      hidden: links.filter((link) => this.isHidden(link)).map((link) => link.id),
    };
  });
  protected readonly empty = computed(() => {
    const { folders, links, hidden } = this.shown();
    return folders.length + links.length + hidden.length === 0;
  });
  protected readonly searchIsPartial = computed(
    () => this.searching() && !this.guard.visible() && this.tree().hasProtected(),
  );

  protected readonly view = signal<View | null>(null);
  protected readonly selectedLink = computed(() => {
    const view = this.view();
    return view && 'id' in view && view.id ? this.tree().link(view.id) : undefined;
  });
  protected readonly selectedFolder = computed(() => {
    const view = this.view();
    return view && 'id' in view && view.id ? this.tree().folder(view.id) : undefined;
  });

  constructor() {
    // Une fenêtre ouverte peut montrer un élément protégé.
    effect(() => {
      if (!this.guard.visible()) untracked(() => this.view.set(null));
    });
  }

  protected isHidden(item: VaultLink | LinkFolder) {
    return !this.guard.visible() && this.tree().isProtected(item);
  }

  /** Un élément sorti d'un dossier supprimé ailleurs garde son nom masqué. */
  protected nameOf(folder: LinkFolder) {
    return !this.guard.visible() && this.tree().isSheltered(folder) ? 'Dossier protégé' : folder.name;
  }

  protected describe(folder: LinkFolder) {
    if (this.isHidden(folder)) return 'Contenu protégé';
    const folders = this.tree().foldersIn(folder.id).length;
    const links = this.tree().linksIn(folder.id).length;
    const parts = [folders && plural(folders, 'dossier'), links && plural(links, 'lien')];
    return parts.filter(Boolean).join(', ') || 'Vide';
  }

  protected placeOf(item: VaultLink | LinkFolder) {
    return [
      'Warez',
      ...this.tree()
        .path(item)
        .map((folder) => folder.name),
    ].join(' › ');
  }

  protected enter(event: Event, folder: LinkFolder) {
    event.preventDefault();
    const open = () => void this.router.navigate(['/warez'], { queryParams: { dossier: folder.id } });
    if (this.isHidden(folder)) this.view.set({ kind: 'reveal', then: open });
    else open();
  }

  protected edit(folder: LinkFolder) {
    const form: View = { kind: 'folder-form', id: folder.id };
    this.view.set(this.isHidden(folder) ? { kind: 'reveal', then: () => this.view.set(form) } : form);
  }

  protected finishReveal() {
    const view = this.view();
    this.view.set(null);
    if (view?.kind === 'reveal') view.then?.();
  }

  protected removeLink(link: VaultLink) {
    return this.remove({ links: [link], folders: [] }, `${link.title} supprimé.`);
  }

  protected removeFolder(folder: LinkFolder) {
    const selection = this.tree().select(folder);
    const inside = selection.links.length ? ` avec ${plural(selection.links.length, 'lien')}` : '';
    return this.remove(selection, `Dossier ${folder.name} supprimé${inside}.`);
  }

  private async remove(selection: LinkSelection, message: string) {
    if (!(await this.update((content) => deleteLinks(content, selection, now())))) return;
    this.view.set(null);
    this.notifications.show(message, {
      duration: 8000,
      action: {
        label: 'Annuler',
        onClick: () => void this.update((content) => restoreLinks(content, selection, now())),
      },
    });
  }

  private async update(change: (content: VaultContent) => VaultContent) {
    try {
      await this.session.update(change);
      return true;
    } catch (error) {
      this.notifications.show(describeError(error), { variant: 'error', duration: 0 });
      return false;
    }
  }
}

function now() {
  return new Date().toISOString();
}
