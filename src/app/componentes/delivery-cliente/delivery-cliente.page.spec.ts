import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DeliveryClientePage } from './delivery-cliente.page';

describe('DeliveryClientePage', () => {
  let component: DeliveryClientePage;
  let fixture: ComponentFixture<DeliveryClientePage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(DeliveryClientePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
