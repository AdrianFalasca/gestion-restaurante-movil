import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';

import { SaosaSpinnerComponent } from './saosa-spinner.component';

describe('SaosaSpinnerComponent', () => {
  let component: SaosaSpinnerComponent;
  let fixture: ComponentFixture<SaosaSpinnerComponent>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [SaosaSpinnerComponent],
    }).compileComponents();

    fixture = TestBed.createComponent(SaosaSpinnerComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
