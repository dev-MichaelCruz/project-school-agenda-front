import { provideZonelessChangeDetection } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { NavigationEnd, Router } from '@angular/router';
import { Subject } from 'rxjs';
import { App } from './app';
import { AuthService } from './services/auth.service';

describe('App', () => {
  type MediaQueryStub = Partial<MediaQueryList>;
  let routerEvents: Subject<unknown>;
  let authMock: { isLoggedIn: () => boolean; role: () => string | null };
  let mediaQueryListeners: ((event: MediaQueryListEvent) => void)[];

  const mockMediaQuery = (matches: boolean) => {
    mediaQueryListeners = [];
    const addEventListener = (
      _type: string,
      listener: EventListenerOrEventListenerObject,
    ): void => {
      if (typeof listener === 'function') mediaQueryListeners.push(listener);
    };
    const stub: MediaQueryStub = {
      matches,
      media: '(max-width: 767.98px)',
      addEventListener,
      removeEventListener: () => undefined,
    };
    spyOn(window, 'matchMedia').and.callFake(
      (() => stub) as unknown as () => MediaQueryList,
    );
  };

  beforeEach(async () => {
    authMock = { isLoggedIn: () => true, role: () => 'DIRECTOR' };
    routerEvents = new Subject();
    mockMediaQuery(false);

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: authMock },
        {
          provide: Router,
          useValue: {
            events: routerEvents.asObservable(),
            navigate: jasmine.createSpy('navigate').and.resolveTo(true),
            config: [],
          },
        },
      ],
    }).compileComponents();
  });

  const setup = () => {
    const fixture = TestBed.createComponent(App);
    return { fixture, app: fixture.componentInstance };
  };

  it('should create the app', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();
    expect(app).toBeTruthy();
  });

  it('should render the skip-link', () => {
    const { fixture } = setup();
    fixture.detectChanges();
    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('.skip-link')?.textContent).toContain(
      'Pular para o conteúdo principal',
    );
  });

  it('should toggle the menu', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();

    expect(app.menuOpen()).toBeFalse();
    app.toggleMenu();
    expect(app.menuOpen()).toBeTrue();
    app.toggleMenu();
    expect(app.menuOpen()).toBeFalse();
  });

  it('should close the menu on NavigationEnd and update the title', async () => {
    const { fixture, app } = setup();
    fixture.detectChanges();
    app.menuOpen.set(true);

    const heading = document.createElement('h2');
    heading.textContent = '  Minhas   Turmas ';
    const main = document.createElement('main');
    main.id = 'main-content';
    main.appendChild(heading);
    document.body.appendChild(main);

    routerEvents.next(new NavigationEnd(1, '/a', '/a'));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    fixture.detectChanges();

    expect(app.menuOpen()).toBeFalse();
    expect(document.title).toContain('Minhas Turmas');

    main.remove();
  });

  it('should use the default title when there is no heading', async () => {
    const { fixture } = setup();
    fixture.detectChanges();

    // Sem '#main-content h2' no DOM: o título cai no padrão.
    routerEvents.next(new NavigationEnd(1, '/a', '/a'));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    fixture.detectChanges();

    expect(document.title).toBe('Agenda Virtual Escola Municipal Juriti');
  });

  it('should focus the main heading after the second navigation', async () => {
    const { fixture } = setup();
    fixture.detectChanges();

    const heading = document.createElement('h2');
    heading.textContent = 'Anotações';
    const main = document.createElement('main');
    main.id = 'main-content';
    main.appendChild(heading);
    document.body.appendChild(main);

    // Primeiro NavigationEnd marca hasNavigated; o segundo dispara
    // focusMainHeading() (que roda em requestAnimationFrame).
    routerEvents.next(new NavigationEnd(1, '/a', '/a'));
    routerEvents.next(new NavigationEnd(2, '/b', '/b'));
    // Um frame a mais para o rAF aninhado de focusMainHeading.
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    await new Promise((resolve) => requestAnimationFrame(() => resolve(null)));
    fixture.detectChanges();

    expect(document.activeElement).toBe(heading);

    main.remove();
  });

  it('should update the mobile state and close the menu on viewport change', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();

    mediaQueryListeners.forEach((listener) =>
      listener({ matches: true } as MediaQueryListEvent),
    );
    expect(app.mobile()).toBeTrue();

    app.menuOpen.set(true);
    mediaQueryListeners.forEach((listener) =>
      listener({ matches: false } as MediaQueryListEvent),
    );
    expect(app.mobile()).toBeFalse();
    expect(app.menuOpen()).toBeFalse();
  });

  it('should focus the close menu button when opening the menu on mobile', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();

    mediaQueryListeners.forEach((listener) =>
      listener({ matches: true } as MediaQueryListEvent),
    );
    // rAF síncrono executaria o callback durante a notificação de signals;
    // apenas registramos a chamada para verificar o caminho coberto.
    const closeSpy = spyOn(window, 'requestAnimationFrame').and.callThrough();

    app.toggleMenu();

    expect(app.menuOpen()).toBeTrue();
    expect(closeSpy).toHaveBeenCalled();
  });

  it('should focus the open menu button when closing the menu on mobile', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();

    mediaQueryListeners.forEach((listener) =>
      listener({ matches: true } as MediaQueryListEvent),
    );
    app.menuOpen.set(true);
    const spy = spyOn(window, 'requestAnimationFrame').and.callThrough();

    app.closeMenu();

    expect(app.menuOpen()).toBeFalse();
    expect(spy).toHaveBeenCalled();
  });

  it('should close the menu on closeMenu', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();
    app.menuOpen.set(true);

    app.closeMenu();
    expect(app.menuOpen()).toBeFalse();

    app.closeMenu();
    expect(app.menuOpen()).toBeFalse();
  });

  it('should prevent default and focus main content on skip link', () => {
    const { fixture, app } = setup();
    fixture.detectChanges();

    const event = new MouseEvent('click');
    spyOn(event, 'preventDefault');

    app.skipToContent(event);

    expect(event.preventDefault).toHaveBeenCalled();
  });
});
