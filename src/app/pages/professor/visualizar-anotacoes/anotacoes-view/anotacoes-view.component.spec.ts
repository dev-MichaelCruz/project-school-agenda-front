import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { AnotacoesViewComponent } from './anotacoes-view.component';

describe('AnotacoesViewComponent', () => {
  let component: AnotacoesViewComponent;
  let fixture: ComponentFixture<AnotacoesViewComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AnotacoesViewComponent],
      providers: [provideZonelessChangeDetection()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(AnotacoesViewComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
