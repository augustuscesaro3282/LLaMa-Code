/*---------------------------------------------------------------------------------------------
 *  Copyright (c) Microsoft Corporation. All rights reserved.
 *  Licensed under the MIT License. See License.txt in the project root for license information.
 *--------------------------------------------------------------------------------------------*/

import { URI } from '../../../../base/common/uri.js';
import { ICommandService } from '../../../../platform/commands/common/commands.js';
import * as arrays from '../../../../base/common/arrays.js';
import { IWorkbenchContribution } from '../../../common/contributions.js';
import { IInstantiationService } from '../../../../platform/instantiation/common/instantiation.js';
import { IEditorService } from '../../../services/editor/common/editorService.js';
import { onUnexpectedError } from '../../../../base/common/errors.js';
import { IWorkspaceContextService, UNKNOWN_EMPTY_WINDOW_WORKSPACE, WorkbenchState } from '../../../../platform/workspace/common/workspace.js';
import { IConfigurationService } from '../../../../platform/configuration/common/configuration.js';
import { ILifecycleService, LifecyclePhase, StartupKind } from '../../../services/lifecycle/common/lifecycle.js';
import { Disposable, toDisposable } from '../../../../base/common/lifecycle.js';
import { IFileService } from '../../../../platform/files/common/files.js';
import { joinPath } from '../../../../base/common/resources.js';
import { IWorkbenchLayoutService, Parts } from '../../../services/layout/browser/layoutService.js';
import { GettingStartedEditorOptions, GettingStartedInput, gettingStartedInputTypeId } from './gettingStartedInput.js';
import { IWorkbenchEnvironmentService } from '../../../services/environment/common/environmentService.js';
import { IStorageService, StorageScope, StorageTarget } from '../../../../platform/storage/common/storage.js';
import { getTelemetryLevel } from '../../../../platform/telemetry/common/telemetryUtils.js';
import { TelemetryLevel } from '../../../../platform/telemetry/common/telemetry.js';
import { IProductService } from '../../../../platform/product/common/productService.js';
import { INotificationService } from '../../../../platform/notification/common/notification.js';
import { localize } from '../../../../nls.js';
import { IEditorResolverService, RegisteredEditorPriority } from '../../../services/editor/common/editorResolverService.js';
import { TerminalCommandId } from '../../terminal/common/terminal.js';
import { IContextKeyService } from '../../../../platform/contextkey/common/contextkey.js';
import { AuxiliaryBarMaximizedContext } from '../../../common/contextkeys.js';
import { mainWindow } from '../../../../base/browser/window.js';
import { getActiveElement } from '../../../../base/browser/dom.js';
import { isWeb } from '../../../../base/common/platform.js';
import { IOnboardingService } from '../../welcomeOnboarding/common/onboardingService.js';
import { ONBOARDING_STORAGE_KEY } from '../../welcomeOnboarding/common/onboardingTypes.js';
import { IChatEntitlementService } from '../../../services/chat/common/chatEntitlementService.js';
import { IDefaultAccountService } from '../../../../platform/defaultAccount/common/defaultAccount.js';
import { $, addDisposableListener } from '../../../../base/browser/dom.js';
import { FileAccess } from '../../../../base/common/network.js';
import { IAuthenticationService } from '../../../services/authentication/common/authentication.js';

interface IKnownSignInAccount {
	providerId: string;
	providerName: string;
	accountId: string;
	fullName: string;
	identifier: string;
	avatar?: string;
}

const knownSignInAccountsStorageKey = 'llamaCode.knownSignInAccounts';

export const restoreWalkthroughsConfigurationKey = 'workbench.welcomePage.restorableWalkthroughs';
export type RestoreWalkthroughsConfigurationValue = { folder: string; category?: string; step?: string };

const configurationKey = 'workbench.startupEditor';
const oldConfigurationKey = 'workbench.welcome.enabled';
const telemetryOptOutStorageKey = 'workbench.telemetryOptOutShown';

export class StartupPageEditorResolverContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.startupPageEditorResolver';

	constructor(
		@IInstantiationService private readonly instantiationService: IInstantiationService,
		@IEditorResolverService editorResolverService: IEditorResolverService
	) {
		super();

		this._register(editorResolverService.registerEditor(
			`${GettingStartedInput.RESOURCE.scheme}:/**`,
			{
				id: GettingStartedInput.ID,
				label: localize('welcome.displayName', "Welcome Page"),
				priority: RegisteredEditorPriority.builtin,
			},
			{
				singlePerResource: true,
				canSupportResource: uri => uri.scheme === GettingStartedInput.RESOURCE.scheme,
			},
			{
				createEditorInput: ({ options }) => {
					return {
						editor: this.instantiationService.createInstance(GettingStartedInput, options as GettingStartedEditorOptions),
						options: {
							...options,
							pinned: false
						}
					};
				}
			}
		));
	}
}

export class StartupPageRunnerContribution extends Disposable implements IWorkbenchContribution {

	static readonly ID = 'workbench.contrib.startupPageRunner';
	private skipSignedOutWelcome = false;
	private knownAccountUpdateQueue: Promise<void> = Promise.resolve();
	constructor(
		@IConfigurationService private readonly configurationService: IConfigurationService,
		@IEditorService private readonly editorService: IEditorService,
		@IFileService private readonly fileService: IFileService,
		@IWorkspaceContextService private readonly contextService: IWorkspaceContextService,
		@ILifecycleService private readonly lifecycleService: ILifecycleService,
		@IWorkbenchLayoutService private readonly layoutService: IWorkbenchLayoutService,
		@IProductService private readonly productService: IProductService,
		@ICommandService private readonly commandService: ICommandService,
		@IWorkbenchEnvironmentService private readonly environmentService: IWorkbenchEnvironmentService,
		@IStorageService private readonly storageService: IStorageService,
		@INotificationService private readonly notificationService: INotificationService,
		@IContextKeyService private readonly contextKeyService: IContextKeyService,
		@IOnboardingService private readonly onboardingService: IOnboardingService,
		@IChatEntitlementService private readonly chatEntitlementService: IChatEntitlementService,
		@IDefaultAccountService private readonly defaultAccountService: IDefaultAccountService,
		@IAuthenticationService private readonly authenticationService: IAuthenticationService,
	) {
		super();

		this.tryShowOnboarding();
		this.run().then(undefined, onUnexpectedError);
		this._register(this.editorService.onDidCloseEditor((e) => {
			if (e.editor instanceof GettingStartedInput) {
				e.editor.selectedCategory = undefined;
				e.editor.selectedStep = undefined;
			}
		}));
		this._register(this.authenticationService.onDidChangeSessions(event => {
			void this.rememberProviderAccounts(event.providerId).catch(onUnexpectedError);
		}));
		this._register(this.authenticationService.onDidRegisterAuthenticationProvider(provider => {
			void this.rememberProviderAccounts(provider.id).catch(onUnexpectedError);
		}));
		void this.refreshKnownSignInAccounts().catch(onUnexpectedError);
	}

	private async run() {

		// Wait for resolving startup editor until we are restored to reduce startup pressure
		await this.lifecycleService.when(LifecyclePhase.Restored);

		if (AuxiliaryBarMaximizedContext.getValue(this.contextKeyService)) {
			// If the auxiliary bar is maximized, we do not show the welcome page.
			return;
		}

		// Always open Welcome page for first-launch, no matter what is open or which startupEditor is set.
		if (
			this.productService.enableTelemetry
			&& this.productService.showTelemetryOptOut
			&& getTelemetryLevel(this.configurationService) !== TelemetryLevel.NONE
			&& !this.environmentService.skipWelcome
			&& !this.storageService.get(telemetryOptOutStorageKey, StorageScope.PROFILE)
		) {
			this.storageService.store(telemetryOptOutStorageKey, true, StorageScope.PROFILE, StorageTarget.USER);
		}

		if (this.tryOpenWalkthroughForFolder()) {
			return;
		}

		if (this.contextService.getWorkbenchState() === WorkbenchState.EMPTY && !this.skipSignedOutWelcome) {
			const defaultAccount = await this.defaultAccountService.getDefaultAccount();
			if (!defaultAccount && !(await this.hasActiveAuthenticationSession())) {
				this.showSignedOutWelcome();
				return;
			}
		}

		const enabled = isStartupPageEnabled(this.configurationService, this.contextService, this.environmentService);
		if (enabled && !this.skipSignedOutWelcome && this.lifecycleService.startupKind !== StartupKind.ReloadedWindow) {

			// Open the welcome even if we opened a set of default editors
			if (!this.editorService.activeEditor || this.layoutService.openedDefaultEditors) {
				const startupEditorSetting = this.configurationService.inspect<string>(configurationKey);

				if (startupEditorSetting.value === 'readme') {
					await this.openReadme();
				} else if (startupEditorSetting.value === 'welcomePage' || startupEditorSetting.value === 'welcomePageInEmptyWorkbench') {
					await this.openGettingStarted(true);
				} else if (startupEditorSetting.value === 'terminal') {
					this.commandService.executeCommand(TerminalCommandId.CreateTerminalEditor);
				}
			}
		}
	}

	private showSignedOutWelcome(): void {
		const workbench = this.layoutService.getContainer(mainWindow);
		const screen = $('.llama-signed-out-screen', { role: 'main', 'aria-labelledby': 'llama-signed-out-title' });
		const hero = $('.llama-signed-out-hero');
		const logo = $('img.llama-signed-out-logo', { alt: localize('metaAiLogoAlt', "Meta AI logo") }) as HTMLImageElement;
		logo.src = FileAccess.asBrowserUri('vs/workbench/contrib/welcomeGettingStarted/browser/media/meta-ai-logo.svg').toString(true);
		const title = $('h1', { id: 'llama-signed-out-title' }, localize('signedOutWelcomeTitle', "Welcome to Llama Code"));
		const description = $('p', {}, localize('signedOutWelcomeDescription', "Sign in to start building with Llama Code."));
		const accountList = $('.llama-signed-out-accounts', { 'aria-label': localize('knownAccounts', "Previously used accounts") });
		const anotherAccountButton = $('button.llama-signed-out-another-account', { type: 'button' }, localize('signedOutWelcomeAnotherAccount', "Sign in with another account")) as HTMLButtonElement;
		const signInButton = $('button.llama-signed-out-sign-in', { type: 'button' },
			$('span.llama-signed-out-sign-in-label', {}, localize('signedOutWelcomeSignIn', "Sign in")),
			$('span.llama-signed-out-sign-in-arrow', { 'aria-hidden': 'true' }, '→')) as HTMLButtonElement;
		const skipButton = $('button.llama-signed-out-skip', { type: 'button' }, localize('signedOutWelcomeSkip', "Skip for now")) as HTMLButtonElement;
		hero.append(logo, title, description, accountList, signInButton, anotherAccountButton, skipButton);
		screen.appendChild(hero);
		workbench.appendChild(screen);
		let resumed = false;
		let closeAccountMenu: (() => void) | undefined;
		const revealWorkbench = (skip = false) => {
			if (resumed) {
				return;
			}
			resumed = true;
			closeAccountMenu?.();
			this.skipSignedOutWelcome = skip;
			screen.remove();
			this.run().then(undefined, onUnexpectedError);
		};
		const renderAccounts = () => {
			const accounts = this.getKnownSignInAccounts();
			accountList.replaceChildren();
			accountList.hidden = accounts.length === 0;
			signInButton.hidden = accounts.length > 0;
			anotherAccountButton.hidden = accounts.length === 0;
			for (const account of accounts) {
				const row = $('.llama-signed-out-account');
				const signInAsAccount = $('button.llama-signed-out-account-main', { type: 'button' }) as HTMLButtonElement;
				const avatar = $('.llama-signed-out-account-avatar');
				if (account.avatar) {
					const image = $('img', { alt: '', 'aria-hidden': 'true' }) as HTMLImageElement;
					image.src = account.avatar;
					image.referrerPolicy = 'no-referrer';
					image.onerror = () => {
						image.remove();
						avatar.textContent = account.fullName.trim().charAt(0).toLocaleUpperCase();
					};
					avatar.appendChild(image);
				} else {
					avatar.textContent = account.fullName.trim().charAt(0).toLocaleUpperCase();
				}
				const details = $('.llama-signed-out-account-details');
				const name = $('.llama-signed-out-account-name', {}, account.fullName);
				const identifier = $('.llama-signed-out-account-identifier', {}, account.identifier || account.providerName);
				details.append(name, identifier);
				signInAsAccount.append(avatar, details);
				const moreButton = $('button.llama-signed-out-account-more', {
					type: 'button',
					'aria-label': localize('accountOptions', "Options for {0}", account.fullName),
					'aria-haspopup': 'menu',
					'aria-expanded': 'false'
				}, '…');
				row.append(signInAsAccount, moreButton);
				accountList.appendChild(row);
				signInAsAccount.addEventListener('click', async () => {
					signInAsAccount.disabled = true;
					try {
						await this.authenticationService.createSession(account.providerId, [], { account: { id: account.accountId, label: account.fullName } });
						revealWorkbench();
					} catch (error) {
						this.notificationService.error(error instanceof Error ? error.message : String(error));
					} finally {
						signInAsAccount.disabled = false;
					}
				});
				moreButton.addEventListener('click', () => {
					closeAccountMenu?.();
					this.showKnownAccountMenu(account, moreButton, renderAccounts, close => closeAccountMenu = close);
				});
			}
		};
		renderAccounts();
		void this.refreshKnownSignInAccounts().then(renderAccounts, onUnexpectedError);
		this._register(toDisposable(() => screen.remove()));
		this._register(this.defaultAccountService.onDidChangeDefaultAccount(account => {
			if (account) {
				revealWorkbench();
			}
		}));
		this._register(addDisposableListener(signInButton, 'click', async () => {
			signInButton.disabled = true;
			try {
				const account = await this.defaultAccountService.signIn();
				if (account) {
					revealWorkbench();
				}
			} catch (error) {
				this.notificationService.error(error instanceof Error ? error.message : String(error));
			} finally {
				signInButton.disabled = false;
			}
		}));
		this._register(addDisposableListener(anotherAccountButton, 'click', async () => {
			anotherAccountButton.disabled = true;
			try {
				const account = await this.defaultAccountService.signIn();
				if (account) {
					revealWorkbench();
				}
			} catch (error) {
				this.notificationService.error(error instanceof Error ? error.message : String(error));
			} finally {
				anotherAccountButton.disabled = false;
			}
		}));
		this._register(addDisposableListener(skipButton, 'click', () => revealWorkbench(true)));
		this._register(addDisposableListener(screen, 'keydown', event => {
			if (event.key !== 'Tab') {
				return;
			}
			const focusable = [...screen.querySelectorAll<HTMLButtonElement>('button:not(:disabled):not([hidden])')];
			const first = focusable[0];
			const last = focusable[focusable.length - 1];
			if (event.shiftKey && mainWindow.document.activeElement === first) {
				event.preventDefault();
				last?.focus();
			} else if (!event.shiftKey && mainWindow.document.activeElement === last) {
				event.preventDefault();
				first?.focus();
			}
		}));
		(screen.querySelector<HTMLButtonElement>('.llama-signed-out-account-main') ?? signInButton).focus();
	}

	private getKnownSignInAccounts(): IKnownSignInAccount[] {
		const stored = this.storageService.get(knownSignInAccountsStorageKey, StorageScope.APPLICATION);
		if (!stored) {
			return [];
		}
		try {
			const accounts = JSON.parse(stored) as IKnownSignInAccount[];
			return Array.isArray(accounts) ? accounts.filter(account => account && typeof account.providerId === 'string' && typeof account.accountId === 'string' && typeof account.fullName === 'string') : [];
		} catch {
			return [];
		}
	}

	private async hasActiveAuthenticationSession(): Promise<boolean> {
		const providers = this.authenticationService.getProviderIds();
		const results = await Promise.allSettled(providers.map(providerId => this.authenticationService.getSessions(providerId)));
		return results.some(result => result.status === 'fulfilled' && result.value.length > 0);
	}

	private async refreshKnownSignInAccounts(): Promise<void> {
		await Promise.allSettled(this.authenticationService.getProviderIds().map(providerId => this.rememberProviderAccounts(providerId)));
	}

	private rememberProviderAccounts(providerId: string): Promise<void> {
		const update = this.knownAccountUpdateQueue.then(() => this.updateKnownAccountsForProvider(providerId));
		this.knownAccountUpdateQueue = update.catch(() => undefined);
		return update;
	}

	private async updateKnownAccountsForProvider(providerId: string): Promise<void> {
		const sessions = await this.authenticationService.getSessions(providerId);
		let providerName = providerId;
		try {
			providerName = this.authenticationService.getProvider(providerId).label;
		} catch { /* Provider may have been unregistered between the event and lookup. */ }
		const accounts = this.getKnownSignInAccounts();
		for (const session of sessions) {
			const account = session.account;
			const known: IKnownSignInAccount = {
				providerId,
				providerName,
				accountId: account.id,
				fullName: account.label,
				identifier: providerId === 'github' ? `@${account.label}` : account.id !== account.label ? account.id : providerName,
				avatar: account.icon?.toString(true),
			};
			const index = accounts.findIndex(candidate => candidate.providerId === providerId && candidate.accountId === account.id);
			if (index >= 0) {
				accounts[index] = { ...accounts[index], ...known };
			} else {
				accounts.push(known);
			}
		}
		this.storageService.store(knownSignInAccountsStorageKey, JSON.stringify(accounts), StorageScope.APPLICATION, StorageTarget.MACHINE);
	}

	private showKnownAccountMenu(account: IKnownSignInAccount, anchor: HTMLElement, rerender: () => void, onClose: (close: () => void) => void): void {
		const menu = $('.llama-signed-out-account-menu', { role: 'menu' });
		const remove = $('button', { role: 'menuitem', type: 'button' }, localize('removeAccount', "Remove account"));
		menu.appendChild(remove);
		const row = anchor.closest('.llama-signed-out-account');
		row?.appendChild(menu);
		anchor.setAttribute('aria-expanded', 'true');
		let outsideListener: ReturnType<typeof addDisposableListener> | undefined;
		const close = () => {
			menu.remove();
			outsideListener?.dispose();
			anchor.setAttribute('aria-expanded', 'false');
			onClose(() => undefined);
		};
		onClose(close);
		const removeAccount = async () => {
			let sessionRemovalError: unknown;
			try {
				const sessions = await this.authenticationService.getSessions(account.providerId);
				await Promise.all(sessions.filter(session => session.account.id === account.accountId).map(session => this.authenticationService.removeSession(account.providerId, session.id)));
			} catch (error) {
				sessionRemovalError = error;
			}
			const accounts = this.getKnownSignInAccounts().filter(candidate => candidate.providerId !== account.providerId || candidate.accountId !== account.accountId);
			this.storageService.store(knownSignInAccountsStorageKey, JSON.stringify(accounts), StorageScope.APPLICATION, StorageTarget.MACHINE);
			close();
			rerender();
			if (sessionRemovalError) {
				this.notificationService.error(sessionRemovalError instanceof Error ? sessionRemovalError.message : String(sessionRemovalError));
			}
		};
		remove.addEventListener('click', () => void removeAccount());
		outsideListener = addDisposableListener(mainWindow.document, 'pointerdown', event => {
			if (!menu.contains(event.target as Node) && event.target !== anchor) {
				close();
			}
		}, true);
	}

	private tryOpenWalkthroughForFolder(): boolean {
		const toRestore = this.storageService.get(restoreWalkthroughsConfigurationKey, StorageScope.PROFILE);
		if (!toRestore) {
			return false;
		}
		else {
			const restoreData: RestoreWalkthroughsConfigurationValue = JSON.parse(toRestore);
			const currentWorkspace = this.contextService.getWorkspace();
			if (restoreData.folder === UNKNOWN_EMPTY_WINDOW_WORKSPACE.id || restoreData.folder === currentWorkspace.folders[0].uri.toString()) {
				const options: GettingStartedEditorOptions = { selectedCategory: restoreData.category, selectedStep: restoreData.step, pinned: false, preserveFocus: this.shouldPreserveFocus() };
				this.editorService.openEditor({
					resource: GettingStartedInput.RESOURCE,
					options
				});
				this.storageService.remove(restoreWalkthroughsConfigurationKey, StorageScope.PROFILE);
				return true;
			}
		}
		return false;
	}

	private async openReadme() {
		const readmes = arrays.coalesce(
			await Promise.all(this.contextService.getWorkspace().folders.map(
				async folder => {
					const folderUri = folder.uri;
					const folderStat = await this.fileService.resolve(folderUri).catch(onUnexpectedError);
					const files = folderStat?.children ? folderStat.children.map(child => child.name).sort() : [];
					const file = files.find(file => file.toLowerCase() === 'readme.md') || files.find(file => file.toLowerCase().startsWith('readme'));
					if (file) { return joinPath(folderUri, file); }
					else { return undefined; }
				})));

		if (!this.editorService.activeEditor) {
			if (readmes.length) {
				const isMarkDown = (readme: URI) => readme.path.toLowerCase().endsWith('.md');
				await Promise.all([
					this.commandService.executeCommand('markdown.showPreview', null, readmes.filter(isMarkDown), { locked: true }).catch(error => {
						this.notificationService.error(localize('startupPage.markdownPreviewError', 'Could not open markdown preview: {0}.\n\nPlease make sure the markdown extension is enabled.', error.message));
					}),
					this.editorService.openEditors(readmes.filter(readme => !isMarkDown(readme)).map(readme => ({ resource: readme, options: { preserveFocus: this.shouldPreserveFocus() } }))),
				]);
			} else {
				// If no readme is found, default to showing the welcome page.
				await this.openGettingStarted();
			}
		}
	}

	private async openGettingStarted(showTelemetryNotice?: boolean) {
		const startupEditorTypeID = gettingStartedInputTypeId;
		const editor = this.editorService.activeEditor;

		// Ensure that the welcome editor won't get opened more than once
		if (editor?.typeId === startupEditorTypeID || this.editorService.editors.some(e => e.typeId === startupEditorTypeID)) {
			return;
		}

		if (startupEditorTypeID === gettingStartedInputTypeId) {
			this.editorService.openEditor({
				resource: GettingStartedInput.RESOURCE,
				options: {
					index: editor ? 0 : undefined,
					pinned: false,
					preserveFocus: this.shouldPreserveFocus(),
					...{ showTelemetryNotice }
				},
			});
		}
	}

	private shouldPreserveFocus(): boolean {
		const activeElement = getActiveElement();
		if (!activeElement || activeElement === mainWindow.document.body || this.layoutService.hasFocus(Parts.EDITOR_PART)) {
			return false; // steal focus if nothing meaningful is focused or editor area has focus
		}

		return true; // do not steal focus
	}

	private tryShowOnboarding(): void {
		if (this.environmentService.skipWelcome) {
			return; // skip welcome flag is set
		}

		if (isWeb) {
			return; // not supported on web (e.g. codespaces, github.dev)
		}

		if (!this.configurationService.getValue<boolean>('workbench.welcomePage.experimentalOnboarding')) {
			return; // experimental onboarding is disabled
		}

		if (this.chatEntitlementService.sentiment.hidden) {
			return; // AI features are hidden, do not show AI-focused onboarding
		}

		if (!this.storageService.isNew(StorageScope.APPLICATION)) {
			return; // only show onboarding for new users who have never used the product before
		}

		if (this.storageService.getBoolean(ONBOARDING_STORAGE_KEY, StorageScope.APPLICATION)) {
			return; // onboarding already completed
		}

		// Show the onboarding overlay on top of the welcome page
		this.onboardingService.show();

		// Mark onboarding as completed when dismissed
		this._register(this.onboardingService.onDidDismiss(() => {
			this.storageService.store(ONBOARDING_STORAGE_KEY, true, StorageScope.APPLICATION, StorageTarget.USER);
		}));
	}
}

function isStartupPageEnabled(configurationService: IConfigurationService, contextService: IWorkspaceContextService, environmentService: IWorkbenchEnvironmentService) {
	if (environmentService.skipWelcome) {
		return false;
	}

	const startupEditor = configurationService.inspect<string>(configurationKey);
	if (!startupEditor.userValue && !startupEditor.workspaceValue) {
		const welcomeEnabled = configurationService.inspect(oldConfigurationKey);
		if (welcomeEnabled.value !== undefined && welcomeEnabled.value !== null) {
			return welcomeEnabled.value;
		}
	}

	return startupEditor.value === 'welcomePage'
		|| startupEditor.value === 'readme'
		|| (contextService.getWorkbenchState() === WorkbenchState.EMPTY && startupEditor.value === 'welcomePageInEmptyWorkbench')
		|| startupEditor.value === 'terminal';
}
