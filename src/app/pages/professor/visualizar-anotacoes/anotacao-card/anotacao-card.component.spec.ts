import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';

import { AnotacaoCardComponent } from './anotacao-card.component';

@Component({
  selector: 'app-anotacao-card-host',
  imports: [AnotacaoCardComponent],
  template: `<app-anotacao-card data="14/12/2026" />`,
})
class HostComponent {}

describe('AnotacaoCardComponent', () => {
  let component: AnotacaoCardComponent;
  let fixture: ComponentFixture<HostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideZonelessChangeDetection()]
    })
    .compileComponents();

    fixture = TestBed.createComponent(HostComponent);
    component = fixture.debugElement.children[0].componentInstance as AnotacaoCardComponent;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
