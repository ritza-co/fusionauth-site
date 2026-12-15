<?php

/**
 * @file
 * Creates the example content that configuration can't carry.
 *
 * Drupal 11.5's standard profile ships no content types, so this script
 * creates the Page type first, then the Home page node, then sets the node
 * as the front page. Run it with: vendor/bin/drush php:script /opt/drupal/content.php
 */

use Drupal\field\Entity\FieldConfig;
use Drupal\field\Entity\FieldStorageConfig;
use Drupal\node\Entity\Node;
use Drupal\node\Entity\NodeType;

if (!NodeType::load('page')) {
  NodeType::create([
    'type' => 'page',
    'name' => 'Page',
    'description' => 'A basic page.',
    'display_submitted' => FALSE,
  ])->save();
  FieldStorageConfig::create([
    'field_name' => 'body',
    'entity_type' => 'node',
    'type' => 'text_with_summary',
  ])->save();
  FieldConfig::create([
    'field_name' => 'body',
    'entity_type' => 'node',
    'bundle' => 'page',
    'label' => 'Body',
    'settings' => ['display_summary' => TRUE],
  ])->save();
  \Drupal::service('entity_display.repository')->getFormDisplay('node', 'page')->save();
  \Drupal::service('entity_display.repository')->getViewDisplay('node', 'page')->save();
}

$node = Node::create([
  'type' => 'page',
  'title' => 'Home',
  'body' => [
    'value' => '<h2>Welcome</h2><p>This is the home page. Log in to see your account.</p>',
    'format' => 'full_html',
  ],
  'status' => 1,
]);
$node->save();

\Drupal::configFactory()->getEditable('system.site')->set('page.front', '/node/' . $node->id())->save();
