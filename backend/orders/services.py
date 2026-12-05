from decimal import Decimal

from django.db import transaction
from django.db.models import F

from catalog.models import Product

from .models import Order, OrderItem


class InsufficientStock(Exception):
    """Raised when at least one product cannot cover the requested quantity."""

    def __init__(self, problems):
        super().__init__('No hay existencias suficientes.')
        # [{product_id, name, requested, available, message}]
        self.problems = problems


def stock_message(name, available):
    if available <= 0:
        return f'No quedan unidades de {name}.'
    if available == 1:
        return f'Solo queda 1 unidad de {name}.'
    return f'Solo quedan {available} unidades de {name}.'


def place_order(user, lines):
    """
    Creates a pending order for user from lines [(product_id, quantity)].

    Everything happens in one transaction: the products are locked with
    SELECT ... FOR UPDATE (in id order, so two orders never wait on each
    other in opposite order), the stock is checked, unit_price stores the
    current price, the total is computed here and the stock is discounted.
    If any product falls short InsufficientStock is raised and nothing is
    written. Prices or totals sent by the client are never used.
    """
    with transaction.atomic():
        ids = sorted({product_id for product_id, _ in lines})
        products = {
            product.pk: product
            for product in Product.objects.select_for_update().filter(pk__in=ids).order_by('pk')
        }

        problems = []
        for product_id, quantity in lines:
            product = products.get(product_id)
            if product is None:
                # Deleted after the request was validated.
                problems.append({
                    'product_id': product_id,
                    'name': None,
                    'requested': quantity,
                    'available': 0,
                    'message': f'El producto {product_id} ya no está disponible.',
                })
            elif product.stock < quantity:
                problems.append({
                    'product_id': product_id,
                    'name': product.name,
                    'requested': quantity,
                    'available': product.stock,
                    'message': stock_message(product.name, product.stock),
                })
        if problems:
            raise InsufficientStock(problems)

        order = Order.objects.create(user=user, status=Order.Status.PENDING, total=Decimal('0.00'))
        items = []
        total = Decimal('0.00')
        for product_id, quantity in lines:
            product = products[product_id]
            item = OrderItem(order=order, product=product, quantity=quantity, unit_price=product.price)
            total += item.subtotal
            items.append(item)
            # F() makes the database do the subtraction on the locked row.
            Product.objects.filter(pk=product_id).update(stock=F('stock') - quantity)
        OrderItem.objects.bulk_create(items)

        order.total = total
        order.save(update_fields=['total'])
    return order
