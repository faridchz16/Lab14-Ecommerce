from datetime import timedelta
from decimal import Decimal

from django.contrib.auth import get_user_model
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.db.models import ProtectedError
from django.test import TestCase
from django.utils import timezone

from catalog.models import Category, Product
from orders.models import Order, OrderItem

User = get_user_model()


def make_user(username='cliente_prueba'):
    # Throwaway user that only exists inside the test database.
    return User.objects.create_user(username=username)


def make_product(name='Mouse inalámbrico', price='49.90'):
    category, _ = Category.objects.get_or_create(name='Accesorios', slug='accesorios')
    return Product.objects.create(category=category, name=name, price=Decimal(price), stock=10)


class OrderModelTests(TestCase):
    def setUp(self):
        self.user = make_user()

    def test_defaults(self):
        order = Order.objects.create(user=self.user)
        self.assertEqual(order.status, Order.Status.PENDING)
        self.assertEqual(order.total, Decimal('0.00'))
        self.assertIsNotNone(order.created_at)

    def test_status_choices(self):
        self.assertEqual(
            [value for value, _ in Order.Status.choices],
            ['pending', 'paid', 'shipped', 'cancelled'],
        )

    def test_invalid_status_fails_validation(self):
        order = Order(user=self.user, status='lost', total=Decimal('0'))
        with self.assertRaises(ValidationError):
            order.full_clean()

    def test_str_includes_id_and_user(self):
        order = Order.objects.create(user=self.user)
        self.assertEqual(str(order), f'Pedido #{order.pk} de cliente_prueba')

    def test_related_name_orders(self):
        order = Order.objects.create(user=self.user)
        self.assertEqual(list(self.user.orders.all()), [order])

    def test_ordered_most_recent_first(self):
        older = Order.objects.create(user=self.user)
        newer = Order.objects.create(user=self.user)
        Order.objects.filter(pk=older.pk).update(created_at=timezone.now() - timedelta(days=1))
        self.assertEqual(list(Order.objects.all()), [newer, older])

    def test_negative_total_rejected_by_database(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            Order.objects.create(user=self.user, total=Decimal('-1.00'))

    def test_deleting_user_deletes_orders(self):
        Order.objects.create(user=self.user)
        self.user.delete()
        self.assertEqual(Order.objects.count(), 0)

    def test_verbose_names_in_spanish(self):
        self.assertEqual(Order._meta.verbose_name, 'pedido')
        self.assertEqual(Order._meta.verbose_name_plural, 'pedidos')


class OrderItemModelTests(TestCase):
    def setUp(self):
        self.order = Order.objects.create(user=make_user())
        self.product = make_product()

    def test_subtotal_is_unit_price_times_quantity(self):
        item = OrderItem.objects.create(
            order=self.order, product=self.product, quantity=3, unit_price=Decimal('49.90')
        )
        self.assertEqual(item.subtotal, Decimal('149.70'))

    def test_subtotal_of_unsaved_empty_item_is_zero(self):
        self.assertEqual(OrderItem().subtotal, Decimal('0.00'))

    def test_unit_price_keeps_purchase_price(self):
        item = OrderItem.objects.create(
            order=self.order, product=self.product, quantity=1, unit_price=self.product.price
        )
        self.product.price = Decimal('99.00')
        self.product.save()
        item.refresh_from_db()
        self.assertEqual(item.unit_price, Decimal('49.90'))

    def test_str(self):
        item = OrderItem.objects.create(
            order=self.order, product=self.product, quantity=2, unit_price=Decimal('49.90')
        )
        self.assertEqual(str(item), '2 × Mouse inalámbrico')

    def test_related_name_items(self):
        item = OrderItem.objects.create(
            order=self.order, product=self.product, quantity=1, unit_price=Decimal('1')
        )
        self.assertEqual(list(self.order.items.all()), [item])

    def test_quantity_zero_fails_validation(self):
        item = OrderItem(order=self.order, product=self.product, quantity=0, unit_price=Decimal('1'))
        with self.assertRaises(ValidationError):
            item.full_clean()

    def test_quantity_zero_rejected_by_database(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            OrderItem.objects.create(
                order=self.order, product=self.product, quantity=0, unit_price=Decimal('1')
            )

    def test_negative_unit_price_rejected_by_database(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            OrderItem.objects.create(
                order=self.order, product=self.product, quantity=1, unit_price=Decimal('-1')
            )

    def test_deleting_order_deletes_items(self):
        OrderItem.objects.create(
            order=self.order, product=self.product, quantity=1, unit_price=Decimal('1')
        )
        self.order.delete()
        self.assertEqual(OrderItem.objects.count(), 0)

    def test_product_in_order_cannot_be_deleted(self):
        OrderItem.objects.create(
            order=self.order, product=self.product, quantity=1, unit_price=Decimal('1')
        )
        with self.assertRaises(ProtectedError):
            self.product.delete()

    def test_verbose_names_in_spanish(self):
        self.assertEqual(OrderItem._meta.verbose_name, 'línea de pedido')
        self.assertEqual(OrderItem._meta.verbose_name_plural, 'líneas de pedido')
