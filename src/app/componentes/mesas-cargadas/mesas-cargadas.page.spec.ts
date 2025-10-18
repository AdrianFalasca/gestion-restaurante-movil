import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MesasCargadasPage } from './mesas-cargadas.page';

describe('MesasCargadasPage', () => {
  let component: MesasCargadasPage;
  let fixture: ComponentFixture<MesasCargadasPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(MesasCargadasPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
