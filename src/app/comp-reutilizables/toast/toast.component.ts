import { Component, Input, OnDestroy, OnInit } from '@angular/core';
import { NgClass } from '@angular/common';

@Component({
  selector: 'app-toast',
  templateUrl: './toast.component.html',
  styleUrls: ['./toast.component.scss'],
  imports: [NgClass],
})
export class ToastComponent  implements OnInit, OnDestroy {
  @Input() mensaje = '';
  @Input() tipo: 'success' | 'danger' | 'info' = 'info';
  @Input() duracion = 3000; // ms
  visible = true;
  private timeoutId: any;

  ngOnInit() {
    this.timeoutId = setTimeout(() => {
      this.visible = false;
    }, this.duracion);
  }

  ngOnDestroy() {
    clearTimeout(this.timeoutId);
  }
}
