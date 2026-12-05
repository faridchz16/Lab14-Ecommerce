from decimal import Decimal

from django.conf import settings
from django.core.validators import MinValueValidator
from django.db import models


class Order(models.Model):
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pendiente'
        PAID = 'paid', 'Pagado'
        SHIPPED = 'shipped', 'Enviado'
        CANCELLED = 'cancelled', 'Cancelado'

    user = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        related_name='orders',
        on_delete=models.CASCADE,
        verbose_name='usuario',
    )
    created_at = models.DateTimeField('fecha de creación', auto_now_add=True)
    status = models.CharField(
        'estado',
        max_length=20,
        choices=Status.choices,
        default=Status.PENDING,
    )
    total = models.DecimalField(
        'total',
        max_digits=10,
        decimal_places=2,
        default=Decimal('0.00'),
        validators=[MinValueValidator(Decimal('0'))],
    )

    class Meta:
        # Most recent orders first; id breaks ties between equal timestamps.
        ordering = ['-created_at', '-id']
        verbose_name = 'pedido'
        verbose_name_plural = 'pedidos'
        constraints = [
            models.CheckConstraint(
                condition=models.Q(total__gte=0),
                name='orders_order_total_gte_0',
            ),
        ]

    def __str__(self):
        return f'Pedido #{self.pk} de {self.user}'


class OrderItem(models.Model):
    order = models.ForeignKey(
        Order,
        related_name='items',
        on_delete=models.CASCADE,
        verbose_name='pedido',
    )
    # PROTECT: a product that appears in an order cannot be deleted,
    # so the purchase history is never left with broken lines.
    product = models.ForeignKey(
        'catalog.Product',
        related_name='order_items',
        on_delete=models.PROTECT,
        verbose_name='producto',
    )
    quantity = models.PositiveIntegerField(
        'cantidad',
        default=1,
        validators=[MinValueValidator(1)],
    )
    # Price at the moment of purchase: later changes to Product.price
    # must not alter orders that were already placed.
    unit_price = models.DecimalField(
        'precio unitario',
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal('0'))],
    )

    class Meta:
        ordering = ['id']
        verbose_name = 'línea de pedido'
        verbose_name_plural = 'líneas de pedido'
        constraints = [
            models.CheckConstraint(
                condition=models.Q(quantity__gte=1),
                name='orders_orderitem_quantity_gte_1',
            ),
            models.CheckConstraint(
                condition=models.Q(unit_price__gte=0),
                name='orders_orderitem_unit_price_gte_0',
            ),
        ]

    def __str__(self):
        return f'{self.quantity} × {self.product}'

    @property
    def subtotal(self):
        if self.unit_price is None or self.quantity is None:
            return Decimal('0.00')
        return self.unit_price * self.quantity
