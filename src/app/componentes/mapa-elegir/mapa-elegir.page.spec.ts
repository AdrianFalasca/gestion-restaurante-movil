import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MapaElegirPage } from './mapa-elegir.page';

describe('MapaElegirPage', () => {
  let component: MapaElegirPage;
  let fixture: ComponentFixture<MapaElegirPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(MapaElegirPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
