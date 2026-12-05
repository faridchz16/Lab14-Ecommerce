from decimal import Decimal

from django.contrib.auth import get_user_model
from django.test import TestCase
from rest_framework.authtoken.models import Token
from rest_framework.test import APIClient

from catalog.models import Category, Product
from orders.models import Order, OrderItem

User = get_user_model()

ORDERS_URL = '/api/orders/'


def order_url(order_id):
    return f'{ORDERS_URL}{order_id}/'


class OrderApiTestCase(TestCase):
    @classmethod
    def setUpTestData(cls):
        # Invented users without password: they only exist in the test database.
        cls.buyer = User.objects.create_user(username='comprador_prueba')
        cls.other = User.objects.create_user(username='otro_prueba')
        audio = Category.objects.create(name='Audio', slug='audio')
        cls.speaker = Product.objects.create(category=audio, name='Parlante', price=Decimal('189.90'), stock=5)
        cls.headphones = Product.objects.create(category=audio, name='Audífonos', price=Decimal('399.00'), stock=1)
        cls.cable = Product.objects.create(category=audio, name='Cable', price=Decimal('0.10'), stock=100)

    def setUp(self):
        self.client = APIClient()
        self.client.force_authenticate(self.buyer)

    def post_order(self, items, **extra):
        return self.client.post(ORDERS_URL, {'items': items, **extra}, format='json')

    def stock(self, product):
        product.refresh_from_db()
        return product.stock


class CreateOrderTests(OrderApiTestCase):
    def test_creates_pending_order_with_lines(self):
        response = self.post_order([
            {'product_id': self.speaker.id, 'quantity': 2},
            {'product_id': self.cable.id, 'quantity': 3},
        ])

        self.assertEqual(response.status_code, 201)
        data = response.json()
        self.assertEqual(data['status'], 'pending')
        self.assertEqual(data['status_display'], 'Pendiente')
        self.assertEqual(len(data['items']), 2)
        self.assertEqual(data['items'][0]['product']['name'], 'Parlante')
        self.assertEqual(data['items'][0]['unit_price'], '189.90')
        self.assertEqual(data['items'][0]['subtotal'], '379.80')
        order = Order.objects.get(pk=data['id'])
        self.assertEqual(order.user, self.buyer)
        self.assertEqual(order.items.count(), 2)

    def test_total_is_calculated_by_the_server(self):
        response = self.post_order([
            {'product_id': self.speaker.id, 'quantity': 2},
            {'product_id': self.cable.id, 'quantity': 3},
        ])

        self.assertEqual(response.json()['total'], '380.10')
        self.assertEqual(Order.objects.get().total, Decimal('380.10'))

    def test_stock_is_discounted(self):
        self.post_order([
            {'product_id': self.speaker.id, 'quantity': 2},
            {'product_id': self.headphones.id, 'quantity': 1},
        ])

        self.assertEqual(self.stock(self.speaker), 3)
        self.assertEqual(self.stock(self.headphones), 0)
        self.assertEqual(self.stock(self.cable), 100)

    def test_prices_status_and_total_sent_by_the_client_are_ignored(self):
        response = self.post_order(
            [{'product_id': self.speaker.id, 'quantity': 1, 'unit_price': '0.01', 'subtotal': '0.01'}],
            total='0.01',
            status='paid',
        )

        self.assertEqual(response.status_code, 201)
        item = OrderItem.objects.get()
        self.assertEqual(item.unit_price, Decimal('189.90'))
        order = Order.objects.get()
        self.assertEqual(order.total, Decimal('189.90'))
        self.assertEqual(order.status, Order.Status.PENDING)

    def test_unit_price_keeps_the_price_of_the_purchase(self):
        self.post_order([{'product_id': self.speaker.id, 'quantity': 1}])
        Product.objects.filter(pk=self.speaker.pk).update(price=Decimal('1.00'))

        order = self.client.get(ORDERS_URL).json()['results'][0]

        self.assertEqual(order['items'][0]['unit_price'], '189.90')
        self.assertEqual(order['total'], '189.90')

    def test_insufficient_stock_returns_409_and_changes_nothing(self):
        response = self.post_order([
            {'product_id': self.speaker.id, 'quantity': 2},
            {'product_id': self.headphones.id, 'quantity': 3},
        ])

        self.assertEqual(response.status_code, 409)
        data = response.json()
        self.assertIn('existencias', data['detail'])
        self.assertEqual(len(data['items']), 1)
        self.assertEqual(data['items'][0]['product_id'], self.headphones.id)
        self.assertEqual(data['items'][0]['available'], 1)
        self.assertEqual(data['items'][0]['message'], 'Solo queda 1 unidad de Audífonos.')
        # Nothing was written, not even the product that had enough stock.
        self.assertEqual(Order.objects.count(), 0)
        self.assertEqual(OrderItem.objects.count(), 0)
        self.assertEqual(self.stock(self.speaker), 5)
        self.assertEqual(self.stock(self.headphones), 1)

    def test_409_lists_a_message_per_product(self):
        Product.objects.filter(pk=self.cable.pk).update(stock=0)

        response = self.post_order([
            {'product_id': self.speaker.id, 'quantity': 6},
            {'product_id': self.cable.id, 'quantity': 1},
        ])

        self.assertEqual(response.status_code, 409)
        self.assertEqual(
            [item['message'] for item in response.json()['items']],
            ['Solo quedan 5 unidades de Parlante.', 'No quedan unidades de Cable.'],
        )

    def test_buying_the_last_unit_then_nothing_is_left(self):
        self.assertEqual(self.post_order([{'product_id': self.headphones.id, 'quantity': 1}]).status_code, 201)
        second = self.post_order([{'product_id': self.headphones.id, 'quantity': 1}])
        self.assertEqual(second.status_code, 409)
        self.assertEqual(Order.objects.count(), 1)

    def test_requires_at_least_one_item(self):
        for payload in ({'items': []}, {}):
            response = self.client.post(ORDERS_URL, payload, format='json')
            self.assertEqual(response.status_code, 400)
            self.assertIn('items', response.json())
        self.assertEqual(Order.objects.count(), 0)

    def test_rejects_repeated_products(self):
        response = self.post_order([
            {'product_id': self.speaker.id, 'quantity': 1},
            {'product_id': self.speaker.id, 'quantity': 2},
        ])
        self.assertEqual(response.status_code, 400)
        self.assertIn('repetido', str(response.json()['items']))
        self.assertEqual(self.stock(self.speaker), 5)

    def test_rejects_quantity_below_one(self):
        for quantity in (0, -1):
            response = self.post_order([{'product_id': self.speaker.id, 'quantity': quantity}])
            self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)

    def test_rejects_unknown_product(self):
        response = self.post_order([{'product_id': 9999, 'quantity': 1}])
        self.assertEqual(response.status_code, 400)
        self.assertIn('9999', str(response.json()))

    def test_requires_authentication(self):
        anonymous = APIClient()
        response = anonymous.post(
            ORDERS_URL, {'items': [{'product_id': self.speaker.id, 'quantity': 1}]}, format='json'
        )
        self.assertEqual(response.status_code, 401)
        self.assertEqual(anonymous.get(ORDERS_URL).status_code, 401)
        self.assertEqual(self.stock(self.speaker), 5)

    def test_works_with_a_token(self):
        token = Token.objects.create(user=self.buyer)
        client = APIClient()
        client.credentials(HTTP_AUTHORIZATION=f'Token {token.key}')
        response = client.post(
            ORDERS_URL, {'items': [{'product_id': self.cable.id, 'quantity': 1}]}, format='json'
        )
        self.assertEqual(response.status_code, 201)

    def test_update_and_delete_are_not_allowed(self):
        order_id = self.post_order([{'product_id': self.cable.id, 'quantity': 1}]).json()['id']
        self.assertEqual(self.client.patch(order_url(order_id), {'status': 'paid'}, format='json').status_code, 405)
        self.assertEqual(self.client.delete(order_url(order_id)).status_code, 405)


class ListOrderTests(OrderApiTestCase):
    def test_lists_only_the_users_orders_newest_first(self):
        first = self.post_order([{'product_id': self.cable.id, 'quantity': 1}]).json()['id']
        second = self.post_order([{'product_id': self.cable.id, 'quantity': 2}]).json()['id']
        Order.objects.create(user=self.other, total=Decimal('5.00'))

        data = self.client.get(ORDERS_URL).json()

        self.assertEqual(data['count'], 2)
        self.assertEqual([order['id'] for order in data['results']], [second, first])

    def test_list_runs_a_fixed_number_of_queries(self):
        for _ in range(3):
            self.post_order([
                {'product_id': self.cable.id, 'quantity': 1},
                {'product_id': self.speaker.id, 'quantity': 1},
            ])
        # session/auth is forced: count + orders + items with products.
        with self.assertNumQueries(3):
            self.client.get(ORDERS_URL)

    def test_retrieve_own_order(self):
        order_id = self.post_order([{'product_id': self.speaker.id, 'quantity': 1}]).json()['id']
        response = self.client.get(order_url(order_id))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()['items'][0]['quantity'], 1)

    def test_another_users_order_answers_404(self):
        foreign = Order.objects.create(user=self.other, total=Decimal('5.00'))
        self.assertEqual(self.client.get(order_url(foreign.id)).status_code, 404)

        own_id = self.post_order([{'product_id': self.cable.id, 'quantity': 1}]).json()['id']
        intruder = APIClient()
        intruder.force_authenticate(self.other)
        self.assertEqual(intruder.get(order_url(own_id)).status_code, 404)
        self.assertEqual(intruder.get(ORDERS_URL).json()['count'], 1)
