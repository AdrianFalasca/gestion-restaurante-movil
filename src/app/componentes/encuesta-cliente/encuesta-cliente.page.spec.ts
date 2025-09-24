import { ComponentFixture, TestBed, waitForAsync } from '@angular/core/testing';

import { EncuestaClientePage } from './encuesta-cliente.page';

describe('EncuestaClientePage', () => {
  let component: EncuestaClientePage;
  let fixture: ComponentFixture<EncuestaClientePage>;

  beforeEach(waitForAsync(() => {
    TestBed.configureTestingModule({
      imports: [EncuestaClientePage],
    }).compileComponents();

    fixture = TestBed.createComponent(EncuestaClientePage);
    component = fixture.componentInstance;
    fixture.detectChanges();
  }));

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});
