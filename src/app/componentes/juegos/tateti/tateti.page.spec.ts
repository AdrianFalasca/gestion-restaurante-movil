import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';

import { TatetiPage } from './tateti.page';

describe('TatetiPage', () => {
  let component: TatetiPage;
  let fixture: ComponentFixture<TatetiPage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [TatetiPage],
    }).compileComponents();

    fixture = TestBed.createComponent(TatetiPage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
