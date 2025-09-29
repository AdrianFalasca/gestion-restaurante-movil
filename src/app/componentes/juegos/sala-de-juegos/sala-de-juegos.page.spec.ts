import { ComponentFixture, TestBed } from '@angular/core/testing';
import { SalaDeJuegosPage } from './sala-de-juegos.page';

describe('SalaDeJuegosPage', () => {
  let component: SalaDeJuegosPage;
  let fixture: ComponentFixture<SalaDeJuegosPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(SalaDeJuegosPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
