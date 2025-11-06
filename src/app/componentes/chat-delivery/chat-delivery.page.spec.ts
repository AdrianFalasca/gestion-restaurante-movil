import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ChatDeliveryPage } from './chat-delivery.page';

describe('ChatDeliveryPage', () => {
  let component: ChatDeliveryPage;
  let fixture: ComponentFixture<ChatDeliveryPage>;

  beforeEach(() => {
    fixture = TestBed.createComponent(ChatDeliveryPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
