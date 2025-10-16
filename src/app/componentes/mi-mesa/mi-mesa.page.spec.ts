import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MiMesaPage } from './mi-mesa.page';

describe('MiMesaPage', () => {
  let component: MiMesaPage;
  let fixture: ComponentFixture<MiMesaPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(MiMesaPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
