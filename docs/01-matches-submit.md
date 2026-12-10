# UML Activity Diagram: відправка результатів матчу (`POST /matches/submit`)

![Activity Diagram POST /matches/submit](./01-matches-submit.png)

## Код діаграми (PlantUML)

```plantuml
@startuml
title Наскрізний процес POST /matches/submit

|Frontend SPA (Client)|
start
:Заповнення та відправка форми результатів матчу;
:POST /api/v1/matches/submit\n(Authorization: Bearer <JWT>, body);

|match-analytics-service|
:Отримати запит POST /api/v1/matches/submit;
:Валідація JWT-токена;

if (JWT валідний?) then ([ні / відсутній])
  |Frontend SPA (Client)|
  :Отримати 401 Unauthorized / 403 Forbidden;
  :Відобразити помилку авторизації;
  stop
else ([так])
  |match-analytics-service|
  :GET /api/v1/rosters/{rosterId}\n(перевірка існування та статусу ростеру);

  |roster-service|
  :Пошук ростеру в БД за rosterId;
  :Повернути DTO ростеру або 404 Not Found;

  |match-analytics-service|
  if (Статус ростеру?) then ([DRAFT або не знайдено (404)])
    |Frontend SPA (Client)|
    :Отримати 400 Bad Request (ErrorDto);
    :Повідомити, що ростер не заблоковано або не існує;
    stop
  elseif (Статус ростеру?) then ([ARCHIVED])
    |Frontend SPA (Client)|
    :Отримати 409 Conflict (ErrorDto);
    :Повідомити, що матч для цього ростеру вже зафіксовано;
    stop
  else ([LOCKED])
    |match-analytics-service|
    :POST /api/v1/ranks/calculate\n(передача статистики гравців);

    |rank-calculator-service|
    :Розрахунок нових значень рейтингу (MMR);
    :Повернути розраховані рейтинги (200 OK);

    |match-analytics-service|
    :POST /api/v1/rosters/{rosterId}/archive\n(архівація ростеру);

    |roster-service|
    :Оновити статус ростеру на ARCHIVED;
    :Повернути 200 OK;

    |match-analytics-service|
    :Зберегти результати матчу та оновлені рейтинги;

    |analytics_db|
    :INSERT записів матчу та аналітики;

    if (Збереження в БД успішне?) then ([помилка БД / збій транзакції])
      |match-analytics-service|
      :Компенсаційний відкат (Saga):\nPOST /api/v1/rosters/{rosterId}/unarchive;

      |roster-service|
      :Повернути статус ростеру з ARCHIVED у LOCKED;
      :Повернути 200 OK;

      |match-analytics-service|
      :Сформувати ErrorDto (500);

      |Frontend SPA (Client)|
      :Отримати 500 Internal Server Error;
      :Повідомити користувача про збій сервера;
      stop
    else ([успішно збережено])
      |match-analytics-service|
      :Сформувати відповідь 201 Created;

      |Frontend SPA (Client)|
      :Отримати 201 Created з аналітикою матчу;
      :Оновити інтерфейс результатами;
      stop
    endif
  endif
endif
@enduml
```